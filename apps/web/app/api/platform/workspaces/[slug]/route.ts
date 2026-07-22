import { deleteWorkspaceAdmin } from "@/lib/api/workspaces/delete-workspace";
import { hashToken } from "@/lib/auth";
import { prisma } from "@dub/prisma";
import { Prisma } from "@dub/prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";

const DUB_PLATFORM_API_KEY = process.env.DUB_PLATFORM_API_KEY;

const workspaceStoreKeys = [
  "onboardingUsage",
  "programOnboarding",
  "conversionsOnboarding",
  "dubPartnersPopupDismissed",
  "dotLinkOfferDismissed",
  "analyticsSettingsConversionTrackingEnabled",
  "analyticsSettingsSiteVisitTrackingEnabled",
  "analyticsSettingsOutboundDomainTrackingEnabled",
  "analyticsSettingsConnectionSetupComplete",
  "analyticsSettingsLeadTrackingSetupComplete",
  "analyticsSettingsSaleTrackingSetupComplete",
] as const;

const patchSchema = z.object({
  allowedHostnames: z.array(z.string()).optional(),
  publishableKey: z
    .union([
      z
        .string()
        .regex(
          /^dub_pk_[A-Za-z0-9_-]{16,64}$/,
          "Invalid publishable key format",
        ),
      z.null(),
    ])
    .optional(),
  conversionEnabled: z.boolean().optional(),
  siteVisitTrackingSettings: z
    .object({
      trackedSitemaps: z
        .array(
          z.object({
            url: z.string(),
            lastCrawledAt: z.string().optional(),
            lastUrlCount: z.number().int().nonnegative().optional(),
          }),
        )
        .max(10)
        .nullable()
        .optional(),
      siteDomainSlug: z.string().nullable().optional(),
      siteLinksFolderId: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  store: z
    .record(
      z.enum(workspaceStoreKeys as unknown as [string, ...string[]]),
      z.any(),
    )
    .optional(),
});

async function verifyPlatformAuth(req: Request): Promise<boolean> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return false;
  }

  const token = authHeader.replace("Bearer ", "");

  if (!DUB_PLATFORM_API_KEY) {
    return false;
  }

  const inputHash = await hashToken(token);
  const expectedHash = await hashToken(DUB_PLATFORM_API_KEY);
  return inputHash === expectedHash;
}

function mergeSiteVisitTrackingSettings(
  existing: unknown,
  patch: Record<string, unknown> | null,
) {
  if (patch === null) {
    return null;
  }

  const base =
    existing && typeof existing === "object"
      ? (existing as Record<string, unknown>)
      : {};

  const out: Record<string, unknown> = {
    trackedSitemaps: patch.trackedSitemaps ?? base.trackedSitemaps ?? [],
  };

  if (patch.siteDomainSlug !== undefined) {
    if (patch.siteDomainSlug !== null) {
      out.siteDomainSlug = patch.siteDomainSlug;
    }
  } else if (base.siteDomainSlug) {
    out.siteDomainSlug = base.siteDomainSlug;
  }

  if (patch.siteLinksFolderId !== undefined) {
    if (patch.siteLinksFolderId !== null) {
      out.siteLinksFolderId = patch.siteLinksFolderId;
    }
  } else if (base.siteLinksFolderId) {
    out.siteLinksFolderId = base.siteLinksFolderId;
  }

  return out;
}

// GET /api/platform/workspaces/[slug] – get workspace tracking settings
export const GET = async (
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) => {
  if (!(await verifyPlatformAuth(req))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { slug } = await params;

  const workspace = await prisma.project.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      name: true,
      allowedHostnames: true,
      publishableKey: true,
      conversionEnabled: true,
      siteVisitTrackingSettings: true,
      store: true,
    },
  });

  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const store = (workspace.store as Record<string, unknown>) ?? {};

  return NextResponse.json({
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    name: workspace.name,
    allowedHostnames: workspace.allowedHostnames ?? [],
    publishableKey: workspace.publishableKey ?? null,
    conversionEnabled: workspace.conversionEnabled,
    siteVisitTrackingSettings: workspace.siteVisitTrackingSettings ?? null,
    store: {
      analyticsSettingsConversionTrackingEnabled:
        store.analyticsSettingsConversionTrackingEnabled ?? false,
      analyticsSettingsSiteVisitTrackingEnabled:
        store.analyticsSettingsSiteVisitTrackingEnabled ?? false,
      analyticsSettingsOutboundDomainTrackingEnabled:
        store.analyticsSettingsOutboundDomainTrackingEnabled ?? false,
      analyticsSettingsConnectionSetupComplete:
        store.analyticsSettingsConnectionSetupComplete ?? false,
      analyticsSettingsLeadTrackingSetupComplete:
        store.analyticsSettingsLeadTrackingSetupComplete ?? false,
      analyticsSettingsSaleTrackingSetupComplete:
        store.analyticsSettingsSaleTrackingSetupComplete ?? false,
    },
  });
};

// PATCH /api/platform/workspaces/[slug] – update workspace tracking settings
export const PATCH = async (
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) => {
  if (!(await verifyPlatformAuth(req))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { slug } = await params;
  const body = await req.json();
  const parsed = patchSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const {
    allowedHostnames,
    publishableKey,
    conversionEnabled,
    siteVisitTrackingSettings,
    store: storeUpdates,
  } = parsed.data;

  const workspace = await prisma.project.findUnique({
    where: { slug },
    select: { id: true, store: true, siteVisitTrackingSettings: true },
  });

  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  // Merge store updates into existing store
  let updatedStore = workspace.store as Record<string, unknown> | null;
  if (storeUpdates && Object.keys(storeUpdates).length > 0) {
    updatedStore = { ...(updatedStore ?? {}), ...storeUpdates };
  }

  // Merge site visit tracking settings
  const mergedSiteVisit =
    siteVisitTrackingSettings !== undefined
      ? mergeSiteVisitTrackingSettings(
          workspace.siteVisitTrackingSettings,
          siteVisitTrackingSettings,
        )
      : undefined;

  const updated = await prisma.project.update({
    where: { slug },
    data: {
      ...(allowedHostnames !== undefined && {
        allowedHostnames: allowedHostnames as Prisma.InputJsonValue,
      }),
      ...(publishableKey !== undefined && { publishableKey }),
      ...(conversionEnabled !== undefined && { conversionEnabled }),
      ...(mergedSiteVisit !== undefined && {
        siteVisitTrackingSettings:
          mergedSiteVisit === null
            ? Prisma.JsonNull
            : (mergedSiteVisit as Prisma.InputJsonValue),
      }),
      ...(updatedStore !== undefined && {
        store:
          updatedStore === null
            ? Prisma.JsonNull
            : (updatedStore as Prisma.InputJsonValue),
      }),
    },
    select: {
      id: true,
      slug: true,
      allowedHostnames: true,
      publishableKey: true,
      conversionEnabled: true,
      siteVisitTrackingSettings: true,
      store: true,
    },
  });

  const storeResult = (updated.store as Record<string, unknown>) ?? {};

  return NextResponse.json({
    workspaceId: updated.id,
    workspaceSlug: updated.slug,
    allowedHostnames: updated.allowedHostnames ?? [],
    publishableKey: updated.publishableKey ?? null,
    conversionEnabled: updated.conversionEnabled,
    siteVisitTrackingSettings: updated.siteVisitTrackingSettings ?? null,
    store: {
      analyticsSettingsConversionTrackingEnabled:
        storeResult.analyticsSettingsConversionTrackingEnabled ?? false,
      analyticsSettingsSiteVisitTrackingEnabled:
        storeResult.analyticsSettingsSiteVisitTrackingEnabled ?? false,
      analyticsSettingsOutboundDomainTrackingEnabled:
        storeResult.analyticsSettingsOutboundDomainTrackingEnabled ?? false,
      analyticsSettingsConnectionSetupComplete:
        storeResult.analyticsSettingsConnectionSetupComplete ?? false,
      analyticsSettingsLeadTrackingSetupComplete:
        storeResult.analyticsSettingsLeadTrackingSetupComplete ?? false,
      analyticsSettingsSaleTrackingSetupComplete:
        storeResult.analyticsSettingsSaleTrackingSetupComplete ?? false,
    },
  });
};

// DELETE /api/platform/workspaces/[slug] – delete a workspace
export const DELETE = async (
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) => {
  if (!(await verifyPlatformAuth(req))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { slug } = await params;

  const workspace = await prisma.project.findUnique({
    where: { slug },
    select: { id: true, slug: true, logo: true, stripeId: true },
  });

  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }
  // admin delete this shizz
  await deleteWorkspaceAdmin(workspace);

  return NextResponse.json({
    id: workspace.id,
    slug: workspace.slug,
    deleted: true,
  });
};
