/**
 * Server-only domain boundary.
 * Phase 2+ will place DB queries, Asia/Dhaka clock enforcement, embedding matching,
 * and audit logging inside /server.
 */
export const SERVER_TIMEZONE = 'Asia/Dhaka' as const;
