import type { QrCredentialRepository, StoredQrCredential } from "./ports";

type Row = StoredQrCredential & { revoked: boolean; revokedAt: Date | null };

export function createInMemoryQrRepository(): QrCredentialRepository & { rows: Row[] } {
  const rows: Row[] = [];
  let counter = 0;

  return {
    rows,
    async replaceActive(userId, encryptedSecret) {
      const now = new Date();
      for (const row of rows) {
        if (row.userId === userId && !row.revoked) {
          row.revoked = true;
          row.revokedAt = now;
        }
      }
      const id = `cred-${++counter}`;
      rows.push({ id, userId, encryptedSecret, revoked: false, revokedAt: null });
      return { id };
    },
    async findActiveById(id) {
      const row = rows.find((r) => r.id === id && !r.revoked);
      return row ? { id: row.id, userId: row.userId, encryptedSecret: row.encryptedSecret } : null;
    },
    async findById(id) {
      const row = rows.find((r) => r.id === id);
      if (!row) return null;
      return {
        id: row.id,
        userId: row.userId,
        encryptedSecret: row.encryptedSecret,
        revokedAt: row.revoked ? (row.revokedAt ?? new Date()) : null,
      };
    },
  };
}
