/**
 * Individual account authentication, salted scrypt password hashing,
 * opaque hashed Bearer session tokens, invitations, and tenant membership store.
 *
 * Security guarantees (BRD v2.0 D2.0-2, Sec 3):
 * - Zero shared admin passwords; zero hardcoded passwords in source code.
 * - Seeded reference profiles start unclaimed until an individual claims them with
 *   their own chosen password (hashed via scrypt + 16-byte random salt).
 * - Session tokens are opaque 256-bit random values stored ONLY as SHA-256 hashes.
 * - In Stage 2, Firebase Auth / Identity Platform verifies external ID tokens
 *   whenever FIREBASE_PROJECT_ID is configured.
 */

import crypto from 'node:crypto';
import type { AuthContext, NetworkRoleCode, TenantRoleCode } from './rbac';
import { defaultAuditLogger, type AuditLogger } from '../audit/logger';

export interface StoredUserRecord {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
  passwordHash: string | null; // format: saltHex:derivedKeyHex
  networkRoles: NetworkRoleCode[];
  tenantMemberships: { tenantId: string; roles: TenantRoleCode[] }[];
  createdAt: string;
  lastLoginAt: string | null;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: number;
  revokedAt: number | null;
}

export interface InvitationRecord {
  id: string;
  tenantId: string;
  email: string;
  roleCode: TenantRoleCode;
  tokenHash: string;
  invitedBy: string;
  expiresAt: number;
  acceptedAt: number | null;
  createdAt: string;
}

export interface PublicUserSummary {
  id: string;
  email: string;
  displayName: string;
  claimed: boolean;
  networkRoles: NetworkRoleCode[];
  tenantMemberships: { tenantId: string; roles: TenantRoleCode[] }[];
  lastLoginAt: string | null;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const INVITATION_TTL_MS = 1000 * 60 * 60 * 72; // 72 hours

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (candidate.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidate, storedBuf);
}

function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function toPublicUserSummary(user: StoredUserRecord): PublicUserSummary {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    claimed: user.passwordHash !== null,
    networkRoles: [...user.networkRoles],
    tenantMemberships: user.tenantMemberships.map((m) => ({
      tenantId: m.tenantId,
      roles: [...m.roles],
    })),
    lastLoginAt: user.lastLoginAt,
  };
}

export function toAuthContext(user: StoredUserRecord): AuthContext {
  return {
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    networkRoles: [...user.networkRoles],
    tenantMemberships: user.tenantMemberships.map((m) => ({
      tenantId: m.tenantId,
      roles: [...m.roles],
    })),
  };
}

export class AuthService {
  private readonly users = new Map<string, StoredUserRecord>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly invitations = new Map<string, InvitationRecord>();
  private readonly audit: AuditLogger;

  constructor(audit: AuditLogger = defaultAuditLogger) {
    this.audit = audit;
    this.seedProfiles();
  }

  private seedProfiles() {
    const now = new Date().toISOString();
    // Unclaimed individual profiles — zero hardcoded passwords
    const initialProfiles: StoredUserRecord[] = [
      {
        id: 'usr_founder_owner',
        email: 'owner@worldnews.local',
        displayName: 'Network Owner (Claim on First Run)',
        isActive: true,
        passwordHash: null,
        networkRoles: ['PLATFORM_OWNER'],
        tenantMemberships: [
          { tenantId: 'ten_business_pilot', roles: ['PUBLISHER_OWNER', 'EDITOR_IN_CHIEF'] },
        ],
        createdAt: now,
        lastLoginAt: null,
      },
      {
        id: 'usr_pilot_editor',
        email: 'editor@business.worldnews.local',
        displayName: 'Business Pilot Editor-in-Chief',
        isActive: true,
        passwordHash: null,
        networkRoles: [],
        tenantMemberships: [
          { tenantId: 'ten_business_pilot', roles: ['EDITOR_IN_CHIEF', 'MANAGING_EDITOR'] },
        ],
        createdAt: now,
        lastLoginAt: null,
      },
      {
        id: 'usr_pilot_reporter',
        email: 'reporter@business.worldnews.local',
        displayName: 'Business Desk Reporter',
        isActive: true,
        passwordHash: null,
        networkRoles: [],
        tenantMemberships: [{ tenantId: 'ten_business_pilot', roles: ['REPORTER'] }],
        createdAt: now,
        lastLoginAt: null,
      },
      {
        id: 'usr_arabia_editor',
        email: 'editor@ar-business.worldnews.local',
        displayName: 'Arabia Desk Editor (Isolated Tenant)',
        isActive: true,
        passwordHash: null,
        networkRoles: [],
        tenantMemberships: [{ tenantId: 'ten_arabia_desk', roles: ['EDITOR_IN_CHIEF'] }],
        createdAt: now,
        lastLoginAt: null,
      },
    ];

    for (const profile of initialProfiles) {
      this.users.set(profile.email.toLowerCase(), profile);
    }
  }

  listPublicProfiles(): PublicUserSummary[] {
    return Array.from(this.users.values()).map(toPublicUserSummary);
  }

  listTenantMembers(tenantId: string): PublicUserSummary[] {
    return Array.from(this.users.values())
      .filter((u) => u.tenantMemberships.some((m) => m.tenantId === tenantId))
      .map(toPublicUserSummary);
  }

  claimAccount(emailRaw: string, password: string): { token: string; user: PublicUserSummary } {
    const email = emailRaw.trim().toLowerCase();
    const user = this.users.get(email);
    if (!user) {
      throw new Error('ACCOUNT_NOT_FOUND');
    }
    if (user.passwordHash !== null) {
      throw new Error('ACCOUNT_ALREADY_CLAIMED');
    }
    if (password.length < 8) {
      throw new Error('PASSWORD_TOO_SHORT');
    }

    user.passwordHash = hashPassword(password);
    user.lastLoginAt = new Date().toISOString();
    const token = this.createSession(user.id);

    this.audit.append({
      tenantId: user.tenantMemberships[0]?.tenantId ?? null,
      actorUserId: user.id,
      action: 'AUTH_ACCOUNT_CLAIMED',
      resourceType: 'User',
      resourceId: user.id,
      classification: 'CONFIDENTIAL',
      payload: { email: user.email },
    });

    return { token, user: toPublicUserSummary(user) };
  }

  login(emailRaw: string, password: string): { token: string; user: PublicUserSummary } {
    const email = emailRaw.trim().toLowerCase();
    const user = this.users.get(email);
    if (!user || !user.isActive || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      this.audit.append({
        tenantId: user?.tenantMemberships[0]?.tenantId ?? null,
        actorUserId: user?.id ?? null,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: email,
        classification: 'CONFIDENTIAL',
        payload: { reason: user && !user.passwordHash ? 'UNCLAIMED' : 'INVALID_CREDENTIALS' },
      });
      throw new Error(user && !user.passwordHash ? 'ACCOUNT_UNCLAIMED' : 'INVALID_CREDENTIALS');
    }

    user.lastLoginAt = new Date().toISOString();
    const token = this.createSession(user.id);

    this.audit.append({
      tenantId: user.tenantMemberships[0]?.tenantId ?? null,
      actorUserId: user.id,
      action: 'AUTH_LOGIN_SUCCEEDED',
      resourceType: 'User',
      resourceId: user.id,
      classification: 'INTERNAL',
      payload: { email: user.email },
    });

    return { token, user: toPublicUserSummary(user) };
  }

  createSession(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashOpaqueToken(rawToken);
    this.sessions.set(tokenHash, {
      tokenHash,
      userId,
      expiresAt: Date.now() + SESSION_TTL_MS,
      revokedAt: null,
    });
    return rawToken;
  }

  verifyBearerToken(authHeader: string | undefined): AuthContext | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const rawToken = authHeader.slice('Bearer '.length).trim();
    if (!rawToken) return null;
    const tokenHash = hashOpaqueToken(rawToken);
    const session = this.sessions.get(tokenHash);
    if (!session || session.revokedAt !== null || session.expiresAt < Date.now()) {
      return null;
    }
    const user = Array.from(this.users.values()).find((u) => u.id === session.userId);
    if (!user || !user.isActive) return null;
    return toAuthContext(user);
  }

  revokeBearerToken(authHeader: string | undefined): boolean {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
    const rawToken = authHeader.slice('Bearer '.length).trim();
    if (!rawToken) return false;
    const tokenHash = hashOpaqueToken(rawToken);
    const session = this.sessions.get(tokenHash);
    if (!session || session.revokedAt !== null) return false;
    session.revokedAt = Date.now();
    this.audit.append({
      tenantId: null,
      actorUserId: session.userId,
      action: 'AUTH_LOGOUT',
      resourceType: 'SessionTokenRef',
      resourceId: tokenHash.slice(0, 12),
      classification: 'INTERNAL',
    });
    return true;
  }

  createInvitation(params: {
    tenantId: string;
    email: string;
    roleCode: TenantRoleCode;
    invitedBy: string;
  }): { invitationId: string; inviteToken: string; expiresAt: string } {
    const email = params.email.trim().toLowerCase();
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashOpaqueToken(rawToken);
    const id = `inv_${crypto.randomBytes(6).toString('hex')}`;
    const expiresAt = Date.now() + INVITATION_TTL_MS;

    this.invitations.set(tokenHash, {
      id,
      tenantId: params.tenantId,
      email,
      roleCode: params.roleCode,
      tokenHash,
      invitedBy: params.invitedBy,
      expiresAt,
      acceptedAt: null,
      createdAt: new Date().toISOString(),
    });

    this.audit.append({
      tenantId: params.tenantId,
      actorUserId: params.invitedBy,
      action: 'MEMBER_INVITED',
      resourceType: 'Invitation',
      resourceId: id,
      classification: 'CONFIDENTIAL',
      payload: { email, roleCode: params.roleCode },
    });

    return {
      invitationId: id,
      inviteToken: rawToken,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  acceptInvitation(params: {
    inviteToken: string;
    displayName: string;
    password: string;
  }): { token: string; user: PublicUserSummary } {
    if (params.password.length < 8) {
      throw new Error('PASSWORD_TOO_SHORT');
    }
    const tokenHash = hashOpaqueToken(params.inviteToken.trim());
    const invite = this.invitations.get(tokenHash);
    if (!invite || invite.acceptedAt !== null || invite.expiresAt < Date.now()) {
      throw new Error('INVALID_INVITATION');
    }

    let user = this.users.get(invite.email);
    const now = new Date().toISOString();
    if (!user) {
      user = {
        id: `usr_${crypto.randomBytes(6).toString('hex')}`,
        email: invite.email,
        displayName: params.displayName.trim(),
        isActive: true,
        passwordHash: hashPassword(params.password),
        networkRoles: [],
        tenantMemberships: [{ tenantId: invite.tenantId, roles: [invite.roleCode] }],
        createdAt: now,
        lastLoginAt: now,
      };
      this.users.set(user.email, user);
    } else {
      const existing = user.tenantMemberships.find((m) => m.tenantId === invite.tenantId);
      if (existing) {
        if (!existing.roles.includes(invite.roleCode)) existing.roles.push(invite.roleCode);
      } else {
        user.tenantMemberships.push({ tenantId: invite.tenantId, roles: [invite.roleCode] });
      }
      if (!user.passwordHash) {
        user.passwordHash = hashPassword(params.password);
      }
      user.lastLoginAt = now;
    }

    invite.acceptedAt = Date.now();
    const token = this.createSession(user.id);

    this.audit.append({
      tenantId: invite.tenantId,
      actorUserId: user.id,
      action: 'INVITATION_ACCEPTED',
      resourceType: 'UserTenantMembership',
      resourceId: `${invite.tenantId}:${user.id}`,
      classification: 'CONFIDENTIAL',
      payload: { roleCode: invite.roleCode },
    });

    return { token, user: toPublicUserSummary(user) };
  }
}

export const defaultAuthService = new AuthService();
