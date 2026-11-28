import { z } from 'zod';

export const socketTicketSchema = z
  .object({
    ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    expiresAt: z.number().int().positive(),
  })
  .strict();
import { uciSchema } from './ai';

export const publicUserSchema = z
  .object({ id: z.uuid(), username: z.string().regex(/^[A-Za-z0-9_]{3,24}$/) })
  .strict();
export type PublicUser = z.infer<typeof publicUserSchema>;
export const credentialsSchema = z
  .object({
    username: z.string().regex(/^[A-Za-z0-9_]{3,24}$/),
    password: z.string().min(6).max(128),
  })
  .strict();
export const sessionSchema = z
  .object({
    user: publicUserSchema.nullable(),
    csrf: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
  })
  .strict();
export type CommunitySession = z.infer<typeof sessionSchema>;
export const gameSettingsSchema = z
  .object({
    timeControl: z
      .object({
        initialSeconds: z.number().int().min(60).max(10800),
        incrementSeconds: z.number().int().min(0).max(60),
      })
      .strict()
      .nullable(),
    helpers: z.object({ white: z.boolean(), black: z.boolean() }).strict(),
  })
  .strict();
export type GameSettings = z.infer<typeof gameSettingsSchema>;
export const legacyGameSettings: GameSettings = {
  timeControl: null,
  helpers: { white: true, black: true },
};
export const gameClockSchema = z
  .object({
    whiteMs: z.number().int().min(0).max(71000000),
    blackMs: z.number().int().min(0).max(71000000),
    runningSince: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type GameClock = z.infer<typeof gameClockSchema>;
export const gameSnapshotSchema = z
  .object({
    id: z.uuid(),
    white: publicUserSchema,
    black: publicUserSchema,
    initialFen: z.string().max(200),
    moves: z.array(uciSchema).max(1000),
    fen: z.string().max(200),
    revision: z.number().int().min(0).max(1001),
    status: z.enum(['active', 'finished']),
    result: z.enum(['*', '1-0', '0-1', '1/2-1/2']),
    reason: z.string().max(150),
    settings: gameSettingsSchema,
    clock: gameClockSchema.nullable(),
    serverNow: z.number().int().nonnegative(),
    stateVersion: z.number().int().nonnegative(),
    rematch: z
      .object({ offeredBy: z.uuid().nullable(), gameId: z.uuid().nullable() })
      .strict(),
  })
  .strict();
export type GameSnapshot = z.infer<typeof gameSnapshotSchema>;
export const gameMoveSchema = z
  .object({
    gameId: z.uuid(),
    commandId: z.uuid(),
    revision: z.number().int().min(0).max(999),
    uci: uciSchema,
  })
  .strict();
export type GameMove = z.infer<typeof gameMoveSchema>;
export const gameJoinSchema = z.object({ gameId: z.uuid() }).strict();
export const gameResignSchema = z
  .object({
    gameId: z.uuid(),
    commandId: z.uuid(),
    revision: z.number().int().min(0).max(1000),
  })
  .strict();
export const gameAckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), game: gameSnapshotSchema }).strict(),
  z
    .object({
      ok: z.literal(false),
      code: z.enum([
        'INVALID',
        'FORBIDDEN',
        'CONFLICT',
        'UNAUTHENTICATED',
        'LIMIT',
        'UNAVAILABLE',
      ]),
      message: z.string().max(240),
    })
    .strict(),
]);
export type GameAck = z.infer<typeof gameAckSchema>;
export const friendRequestSchema = z
  .object({ username: z.string().regex(/^[A-Za-z0-9_]{3,24}$/) })
  .strict();
export const friendActionSchema = z
  .object({ id: z.uuid(), action: z.enum(['accept', 'decline', 'remove']) })
  .strict();
export const invitationSchema = z
  .object({
    id: z.uuid(),
    from: publicUserSchema,
    to: publicUserSchema,
    color: z.enum(['white', 'black']),
    status: z.enum(['pending', 'accepted', 'declined']),
    expiresAt: z.number().int().positive(),
    settings: gameSettingsSchema,
  })
  .strict();
export const inviteRequestSchema = z
  .object({
    friendId: z.uuid(),
    color: z.enum(['white', 'black']),
    settings: gameSettingsSchema.default(legacyGameSettings),
  })
  .strict();
export const inviteActionSchema = z
  .object({ id: z.uuid(), action: z.enum(['accept', 'decline']) })
  .strict();
export const rematchRequestSchema = z
  .object({ gameId: z.uuid(), action: z.enum(['offer', 'accept', 'decline']) })
  .strict();
export const lobbySchema = z
  .object({
    friends: z
      .array(z.object({ id: z.uuid(), user: publicUserSchema }).strict())
      .max(200),
    incoming: z
      .array(z.object({ id: z.uuid(), user: publicUserSchema }).strict())
      .max(100),
    outgoing: z
      .array(z.object({ id: z.uuid(), user: publicUserSchema }).strict())
      .max(100),
    invitations: z.array(invitationSchema).max(100),
    games: z.array(gameSnapshotSchema).max(20),
  })
  .strict();
export type Lobby = z.infer<typeof lobbySchema>;
