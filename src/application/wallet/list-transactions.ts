import { parseInput } from "@/application/shared/input-error";
import type { WalletRepository, WalletTransactionFilter } from "./ports";
import { transactionFilterSchema, transactionPageSchema } from "./wallet-input";

export function createListTransactions<TransactionContext>(
  repo: WalletRepository<TransactionContext>,
) {
  return async function listTransactions(
    userId: string,
    rawPage: unknown = 1,
    rawFilter?: unknown,
  ) {
    const page = parseInput<"page", typeof transactionPageSchema>(transactionPageSchema, rawPage);
    if (rawFilter === undefined) {
      return repo.listTransactions(userId, page);
    }
    const filter: WalletTransactionFilter = transactionFilterSchema.parse(rawFilter);
    return repo.listTransactions(userId, page, filter);
  };
}
