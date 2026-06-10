import { createId } from "@/lib/api/create-id";
import { generateRandomString } from "@/lib/api/utils/generate-random-string";
import { createWorkspaceId } from "@/lib/api/workspaces/create-workspace-id";
import { hashToken } from "@/lib/auth";
import { prisma } from "@dub/prisma";
import { nanoid } from "@dub/utils";
import { NextResponse } from "next/server";

const DUB_PLATFORM_API_KEY = process.env.DUB_PLATFORM_API_KEY;

export const POST = async (req: Request) => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response("Unauthorized", { status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");

  if (DUB_PLATFORM_API_KEY) {
    const inputHash = await hashToken(token);
    const expectedHash = await hashToken(DUB_PLATFORM_API_KEY);
    if (inputHash !== expectedHash) {
      return new Response("Unauthorized", { status: 401 });
    }
  } else {
    return new Response("Unauthorized: Platform not configured", { status: 401 });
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
      throw new Error(`User not found: id=${ownerId}, email=${ownerEmail}`);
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
        payoutsLimit: 2147483647, // Max INT for MySQL
        payoutsUsage: 0,
        domainsLimit: 250,
        tagsLimit: 2147483647,
        foldersLimit: 2147483647,
        groupsLimit: 2147483647,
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

    const machineUser = await tx.user.create({
      data: {
        id: createId({ prefix: "user_" }),
        name: `${name} (Station)`,
        isMachine: true,
      },
    });

    await tx.projectUsers.create({
      data: {
        userId: machineUser.id,
        projectId: newWorkspace.id,
        role: "member",
      },
    });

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