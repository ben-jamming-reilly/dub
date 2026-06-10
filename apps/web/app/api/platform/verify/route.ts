import { hashToken } from "@/lib/auth";
import { NextResponse } from "next/server";

const DUB_PLATFORM_API_KEY = process.env.DUB_PLATFORM_API_KEY;

export const GET = async (req: Request) => {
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

  return NextResponse.json({ valid: true });
};