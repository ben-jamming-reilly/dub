import { hashToken } from "@/lib/auth";
import { NextResponse } from "next/server";

const PLATFORM_API_KEY_HASH = process.env.PLATFORM_API_KEY_HASH;

export const GET = async (req: Request) => {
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

  return NextResponse.json({ valid: true });
};