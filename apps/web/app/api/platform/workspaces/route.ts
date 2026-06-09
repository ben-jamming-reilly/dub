import { createId } from "@/lib/api/create-id";
import { generateRandomString } from "@/lib/api/utils/generate-random-string";
import { createWorkspaceId } from "@/lib/api/workspaces/create-workspace-id";
import { hashToken } from "@/lib/auth";
import { prisma } from "@dub/prisma";
import { nanoid } from "@dub/utils";
import { NextResponse } from "next/server";

const PLATFORM_API_KEY_HASH = process.env.PLATFORM_API_KEY_HASH;

export const POST = async (req: Request) => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response("Unauthorized", { status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");

  if (PLATFORM_API_KEY_HASH) {
    const inputHash = await hashToken(token);
    if (inputHash !== PLATFORM_API_KEY_HASH) {
      return new Response("Unauthorized", { status: 401 });
    }
  } else {
    if (token !== process.env.PLATFORM_API_KEY) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const { name, slug, ownerId, ownerEmail } = await req.json();

  let apiToken: string | null = null;

  const workspace = await prisma.$transaction(async (tx) => {
    let user = ownerId
      ? await tx.user.findUnique({ where: { id: ownerId } })
      : null;

    if (!user && ownerEmail) {
      user = await tx.user.findUnique({ where: { email: ownerEmail } });
    }

    if (!user) {
      throw new Error("User not found");
    }

    const workspaceId = createWorkspaceId();

    const newWorkspace = await tx.project.create({
      data: {
        id: workspaceId,
        name,
        slug,
        plan: "enterprise",
        planTier: 1,
        usageLimit: 5_000_000,
        usage: 0,
        linksLimit: 500_000,
        linksUsage: 0,
        payoutsLimit: Number.MAX_SAFE_INTEGER,
        payoutsUsage: 0,
        domainsLimit: 250,
        tagsLimit: Number.MAX_SAFE_INTEGER,
        foldersLimit: Number.MAX_SAFE_INTEGER,
        groupsLimit: Number.MAX_SAFE_INTEGER,
        networkInvitesLimit: 20,
        usersLimit: 30,
        aiLimit: 1_000,
        aiUsage: 0,
        billingCycleStart: new Date().getDate(),
        invoicePrefix: generateRandomString(8),
        inviteCode: nanoid(24),
        defaultDomains: { create: {} },
        users: {
          create: {
            userId: user.id,
            role: "owner",
            notificationPreference: { create: {} },
          },
        },
      },
    });

    // Create a machine user for the platform API key
    const machineUser = await tx.user.create({
      data: {
        id: createId({ prefix: "user_" }),
        name: `${name} (Station)`,
        isMachine: true,
      },
    });

    // Add machine user to workspace as member
    await tx.projectUsers.create({
      data: {
        userId: machineUser.id,
        projectId: newWorkspace.id,
        role: "member",
      },
    });

    // Create API token for machine user
    apiToken = `dub_${nanoid(24)}`;
    const hashedKey = await hashToken(apiToken);

    await tx.restrictedToken.create({
      data: {
        name: `Station Platform Key (${slug})`,
        hashedKey,
        partialKey: `${apiToken.slice(0, 3)}...${apiToken.slice(-4)}`,
        userId: machineUser.id,
        projectId: newWorkspace.id,
        scopes: null,
      },
    });

    return newWorkspace;
  });

  return NextResponse.json({
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    apiKey: apiToken,
  });
};
