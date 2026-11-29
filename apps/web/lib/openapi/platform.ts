import type { ZodOpenApiPathsObject } from "zod-openapi";
import * as z from "zod/v4";

const security = [{ platformToken: [] }];
const slug = {
  name: "slug",
  in: "path" as const,
  required: true,
  schema: { type: "string" as const },
};
const unauthorized = {
  description: "Missing or invalid platform API key",
  content: { "text/plain": { schema: { type: "string" as const } } },
};
const notFound = {
  description: "Workspace not found",
  content: { "application/json": { schema: z.object({ error: z.string() }) } },
};
const siteVisitTrackingSettings = z.object({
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
});
const storeFlags = z.object({
  analyticsSettingsConversionTrackingEnabled: z.boolean(),
  analyticsSettingsSiteVisitTrackingEnabled: z.boolean(),
  analyticsSettingsOutboundDomainTrackingEnabled: z.boolean(),
  analyticsSettingsConnectionSetupComplete: z.boolean(),
  analyticsSettingsLeadTrackingSetupComplete: z.boolean(),
  analyticsSettingsSaleTrackingSetupComplete: z.boolean(),
});
const workspaceSettings = z.object({
  workspaceId: z.string(),
  workspaceSlug: z.string(),
  allowedHostnames: z.array(z.string()),
  publishableKey: z.string().nullable(),
  conversionEnabled: z.boolean(),
  siteVisitTrackingSettings: siteVisitTrackingSettings.nullable(),
  store: storeFlags,
});

export const platformPaths: ZodOpenApiPathsObject = {
  "/platform/verify": {
    get: {
      operationId: "verifyPlatformKey",
      summary: "Verify a platform API key",
      security,
      responses: {
        "200": {
          description: "Valid platform key",
          content: {
            "application/json": {
              schema: z.object({ valid: z.literal(true) }),
            },
          },
        },
        "401": unauthorized,
      },
    },
  },
  "/platform/workspaces": {
    post: {
      operationId: "createPlatformWorkspace",
      summary: "Create a workspace and its Station API key",
      security,
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              name: z.string(),
              slug: z.string(),
              ownerId: z.string().optional(),
              ownerEmail: z.string().optional(),
            }),
          },
        },
      },
      responses: {
        "200": {
          description: "Created workspace and API key",
          content: {
            "application/json": {
              schema: z.object({
                workspaceId: z.string(),
                workspaceSlug: z.string(),
                apiKey: z.string(),
              }),
            },
          },
        },
        "401": unauthorized,
      },
    },
  },
  "/platform/workspaces/{slug}": {
    get: {
      operationId: "getPlatformWorkspace",
      summary: "Get workspace tracking settings",
      security,
      parameters: [slug],
      responses: {
        "200": {
          description: "Workspace tracking settings",
          content: {
            "application/json": {
              schema: workspaceSettings.extend({ name: z.string() }),
            },
          },
        },
        "401": unauthorized,
        "404": notFound,
      },
    },
    patch: {
      operationId: "updatePlatformWorkspace",
      summary: "Update workspace tracking settings",
      security,
      parameters: [slug],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              allowedHostnames: z.array(z.string()).optional(),
              publishableKey: z
                .string()
                .regex(/^dub_pk_[A-Za-z0-9_-]{16,64}$/)
                .nullable()
                .optional(),
              conversionEnabled: z.boolean().optional(),
              siteVisitTrackingSettings: siteVisitTrackingSettings
                .nullable()
                .optional(),
              store: z
                .record(
                  z.enum([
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
                  ]),
                  z.unknown(),
                )
                .optional(),
            }),
          },
        },
      },
      responses: {
        "200": {
          description: "Updated workspace tracking settings",
          content: { "application/json": { schema: workspaceSettings } },
        },
        "400": {
          description: "Invalid request body",
          content: {
            "application/json": {
              schema: z.object({ error: z.string(), details: z.unknown() }),
            },
          },
        },
        "401": unauthorized,
        "404": notFound,
      },
    },
    delete: {
      operationId: "deletePlatformWorkspace",
      summary: "Delete a workspace",
      security,
      parameters: [slug],
      responses: {
        "200": {
          description: "Deleted workspace",
          content: {
            "application/json": {
              schema: z.object({
                id: z.string(),
                slug: z.string(),
                deleted: z.literal(true),
              }),
            },
          },
        },
        "401": unauthorized,
        "404": notFound,
      },
    },
  },
};
