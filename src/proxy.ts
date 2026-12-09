import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { legacyWorkersDevRedirect } from "./lib/canonical-host";

/** 301 the stable workers.dev host to the custom domain. Local dev and preview hosts pass through. */
export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? request.nextUrl.host;
  const target = legacyWorkersDevRedirect(host, request.nextUrl);
  if (!target) return NextResponse.next();
  return NextResponse.redirect(target, 301);
}
