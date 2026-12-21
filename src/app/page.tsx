"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/app-state";
import { Skel } from "@/components/ui-bits";

export default function Home() {
  const { status } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (status) router.replace(status.hosted ? "/demo" : status.onboarded ? "/today" : "/onboarding");
  }, [status, router]);
  return (
    <div className="space-y-3 p-5">
      <Skel className="h-8 w-40" />
      <Skel className="h-32" />
      <Skel className="h-24" />
    </div>
  );
}
