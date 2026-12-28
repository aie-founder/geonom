/**
 * Stage 2 (M8.4) PostgreSQL Row-Level Security transaction helper.
 * Ensures every Prisma/SQL transaction binds app.tenant_id, app.user_id, and
 * app.network_admin via SET LOCAL so connection pooling never leaks tenant context.
 */

export interface SqlExecutor {
  $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown>;
}

export interface RlsSessionContext {
  tenantId: string | null;
  userId?: string | null;
  isNetworkAdmin?: boolean;
}

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function assertSafeRlsIdentifier(value: string | null | undefined, label: string): string {
  if (!value) return '';
  if (!SAFE_ID_PATTERN.test(value)) {
    throw new Error(`INVALID_RLS_${label.toUpperCase()}`);
  }
  return value;
}

/**
 * Generates parameterized SET LOCAL statements for PostgreSQL RLS.
 * Safe against SQL injection because identifiers are strictly validated.
 */
export function buildSetLocalRlsStatements(ctx: RlsSessionContext): {
  tenantId: string;
  userId: string;
  networkAdmin: 'true' | 'false';
  statements: string[];
} {
  const tenantId = assertSafeRlsIdentifier(ctx.tenantId, 'tenant_id');
  const userId = assertSafeRlsIdentifier(ctx.userId ?? null, 'user_id');
  const networkAdmin = ctx.isNetworkAdmin ? 'true' : 'false';

  return {
    tenantId,
    userId,
    networkAdmin,
    statements: [
      `SELECT set_config('app.tenant_id', '${tenantId}', true);`,
      `SELECT set_config('app.current_tenant_id', '${tenantId}', true);`,
      `SELECT set_config('app.user_id', '${userId}', true);`,
      `SELECT set_config('app.network_admin', '${networkAdmin}', true);`,
    ],
  };
}

/**
 * Binds RLS session variables for the lifetime of the active DB transaction.
 */
export async function applyTransactionRlsContext(
  tx: SqlExecutor,
  ctx: RlsSessionContext,
): Promise<void> {
  const built = buildSetLocalRlsStatements(ctx);
  for (const stmt of built.statements) {
    await tx.$executeRawUnsafe(stmt);
  }
}
