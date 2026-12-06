"use client";

import { useEffect } from "react";

import { saveSnapshot, type SnapshotData, type SnapshotKind } from "@/lib/offline-storage";

export function OfflineSnapshot<K extends SnapshotKind>({
  userId,
  kind,
  data,
}: {
  userId: string;
  kind: K;
  data: SnapshotData[K];
}) {
  useEffect(() => {
    void saveSnapshot(userId, kind, data);
  }, [userId, kind, data]);
  return null;
}
