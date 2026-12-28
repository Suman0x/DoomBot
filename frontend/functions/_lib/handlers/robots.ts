import { APPEARANCE_PRESETS, calculateRobotStats, createRobotSchema, isAdminEmail, PREMIUM_PART_IDS, updateRobotSchema } from '@doombot/shared';
import type { ApiContext } from '../types';
import { awardXpAndCheckProgress } from '../gamification';
import { HttpError, jsonResponse, readJsonBody } from '../http';
import { ensureStarterSeed, mapMongoRobot, mapMongoUser, toObjectId } from '../mongo';

function defaultProgram() {
  return {
    workspaceJson: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'doombot_when_start',
            id: 'default_start',
            x: 32,
            y: 32,
            next: {
              block: {
                type: 'doombot_forever',
                id: 'default_forever',
                inputs: {
                  DO: {
                    block: {
                      type: 'doombot_if_else',
                      id: 'default_if',
                      inputs: {
                        COND: { block: { type: 'doombot_obstacle_detected', id: 'default_obs' } },
                        THEN: {
                          block: {
                            type: 'doombot_turn_right',
                            id: 'default_turn',
                            fields: { ANGLE: 60 },
                            next: {
                              block: { type: 'doombot_wait', id: 'default_wait', fields: { SECONDS: 0.3 } },
                            },
                          },
                        },
                        ELSE: {
                          block: { type: 'doombot_move_forward', id: 'default_fwd', fields: { SPEED: 75 } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
    compiled: {
      version: 1,
      onStart: [
        {
          id: 'def_forever',
          type: 'FOREVER' as const,
          body: [
            {
              id: 'def_if',
              type: 'IF' as const,
              condition: { kind: 'OBSTACLE_DETECTED' as const },
              thenBranch: [
                { id: 'def_turn', type: 'TURN_RIGHT' as const, angle: 60 },
                { id: 'def_wait', type: 'WAIT' as const, seconds: 0.3 },
              ],
              elseBranch: [{ id: 'def_fwd', type: 'MOVE_FORWARD' as const, speed: 75 }],
            },
          ],
        },
      ],
      onObstacle: [],
      onLowBattery: [],
      variables: [],
      blockCount: 6,
    },
    updatedAt: new Date().toISOString(),
  };
}

export async function handleListMyRobots(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const docs = await ctx.db.collection('robots').find({ ownerId: ctx.userId }).sort({ updatedAt: -1 }).toArray();
  return jsonResponse({ robots: docs.map(mapMongoRobot) });
}

export async function handleExploreRobots(ctx: ApiContext): Promise<Response> {
  await ensureStarterSeed(ctx.db, ctx.env);
  const url = new URL(ctx.request.url);
  const q = (url.searchParams.get('q') || '').toLowerCase().trim();
  const chassis = (url.searchParams.get('chassis') || '').trim();
  const sort = url.searchParams.get('sort') || 'popular';

  const docs = await ctx.db.collection('robots').find({ isPublished: true }).toArray();
  let robots = docs.map(mapMongoRobot);

  if (q) {
    robots = robots.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        (r.ownerUsername || '').toLowerCase().includes(q)
    );
  }
  if (chassis && chassis !== 'all') {
    robots = robots.filter((r) => r.chassisType === chassis);
  }
  if (sort === 'newest') {
    robots.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else if (sort === 'score') {
    robots.sort((a, b) => (b.stats?.performanceScore || 0) - (a.stats?.performanceScore || 0));
  } else {
    robots.sort((a, b) => b.likes - a.likes);
  }
  return jsonResponse({ robots });
}

export async function handleGetRobot(ctx: ApiContext, id: string): Promise<Response> {
  const oid = toObjectId(id);
  if (!oid) throw new HttpError(404, 'Robot not found');
  const doc = await ctx.db.collection('robots').findOne({ _id: oid });
  if (!doc) throw new HttpError(404, 'Robot not found');
  const robot = mapMongoRobot(doc);
  if (!robot.isPublished && robot.ownerId !== ctx.userId) {
    throw new HttpError(403, 'Access denied to private robot design');
  }
  return jsonResponse({ robot });
}

export async function handleCreateRobot(ctx: ApiContext): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const userOid = toObjectId(ctx.userId);
  if (!userOid) throw new HttpError(401, 'Unauthorized');

  const userDoc = await ctx.db.collection('users').findOne({ _id: userOid });
  if (!userDoc) throw new HttpError(404, 'User not found');
  const user = mapMongoUser(userDoc);

  const body = await readJsonBody(ctx.request);
  const parsed = createRobotSchema.parse(body);
  const usesApexParts =
    PREMIUM_PART_IDS.includes(parsed.chassisType) ||
    parsed.components.some((c) => PREMIUM_PART_IDS.includes(c.componentId));
  if (usesApexParts && !user.entitlements?.apexParts && !isAdminEmail(user.email)) {
    throw new HttpError(403, 'Apex Parts Pack (₹99) required to save or equip premium parts.');
  }
  const stats = calculateRobotStats(parsed.chassisType, parsed.components);
  const appearance = parsed.appearance || APPEARANCE_PRESETS[0].appearance;
  const program = parsed.program
    ? {
        workspaceJson: parsed.program.workspaceJson,
        compiled: parsed.program.compiled,
        updatedAt: new Date().toISOString(),
      }
    : defaultProgram();

  const now = new Date();
  const insertDoc = {
    ownerId: user.id,
    ownerUsername: user.username,
    name: parsed.name,
    description: parsed.description,
    chassisType: parsed.chassisType,
    components: parsed.components,
    appearance,
    stats,
    program,
    isPublished: parsed.isPublished ?? false,
    compileXpAwarded: false,
    likes: 0,
    likedBy: [] as string[],
    clonesCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const res = await ctx.db.collection('robots').insertOne(insertDoc);
  const robot = mapMongoRobot({ ...insertDoc, _id: res.insertedId });

  await ctx.db.collection('activities').insertOne({
    userId: user.id,
    type: 'robot_created',
    title: `Built ${robot.name}`,
    subtitle: `Performance Score: ${robot.stats.performanceScore}`,
    xp: 40,
    createdAt: now,
    updatedAt: now,
  });

  const gamification = await awardXpAndCheckProgress(ctx.db, user.id, 40, {
    robotCreated: true,
    robotPublished: robot.isPublished,
  });

  return jsonResponse({ robot, gamification }, 201);
}

export async function handleUpdateRobot(ctx: ApiContext, id: string): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(id);
  if (!oid) throw new HttpError(404, 'Robot not found');

  const existingDoc = await ctx.db.collection('robots').findOne({ _id: oid });
  if (!existingDoc) throw new HttpError(404, 'Robot not found');
  const existing = mapMongoRobot(existingDoc);
  if (existing.ownerId !== ctx.userId) {
    throw new HttpError(403, 'You do not own this robot');
  }

  const body = await readJsonBody(ctx.request);
  const parsed = updateRobotSchema.parse(body);
  const { program: parsedProgram, ...restParsed } = parsed;
  const chassisType = parsed.chassisType ?? existing.chassisType;
  const components = parsed.components ?? existing.components;
  const usesApexParts =
    PREMIUM_PART_IDS.includes(chassisType) ||
    components.some((c) => PREMIUM_PART_IDS.includes(c.componentId));
  if (usesApexParts) {
    const ownerOid = toObjectId(ctx.userId);
    const ownerDoc = ownerOid ? await ctx.db.collection('users').findOne({ _id: ownerOid }) : null;
    if (!ownerDoc?.entitlements?.apexParts && !isAdminEmail(ownerDoc?.email)) {
      throw new HttpError(403, 'Apex Parts Pack (₹99) required to save or equip premium parts.');
    }
  }
  const stats = calculateRobotStats(chassisType, components);

  const patch: Record<string, unknown> = {
    ...restParsed,
    chassisType,
    components,
    stats,
    updatedAt: new Date(),
  };

  if (parsedProgram) {
    patch.program = {
      workspaceJson: parsedProgram.workspaceJson,
      compiled: parsedProgram.compiled,
      updatedAt: new Date().toISOString(),
    };
  }

  const updatedDoc = await ctx.db
    .collection('robots')
    .findOneAndUpdate({ _id: oid }, { $set: patch }, { returnDocument: 'after' });
  const updated = updatedDoc ? mapMongoRobot(updatedDoc) : existing;

  let gamification = null;
  if (parsed.program && parsed.program.compiled?.onStart?.length > 0) {
    const claim = await ctx.db
      .collection('robots')
      .updateOne(
        { _id: oid, compileXpAwarded: { $ne: true } },
        { $set: { compileXpAwarded: true } }
      );
    if (claim.modifiedCount === 1) {
      gamification = await awardXpAndCheckProgress(ctx.db, ctx.userId, 15, { programCompiled: true });
    }
  }
  if (parsed.isPublished && !existing.isPublished) {
    const now = new Date();
    await ctx.db.collection('activities').insertOne({
      userId: ctx.userId,
      type: 'robot_published',
      title: `Published ${updated.name}`,
      subtitle: 'Shared blueprint to Community Explore',
      xp: 50,
      createdAt: now,
      updatedAt: now,
    });
    gamification = await awardXpAndCheckProgress(ctx.db, ctx.userId, 50, { robotPublished: true });
  }

  return jsonResponse({ robot: updated, gamification });
}

export async function handleDeleteRobot(ctx: ApiContext, id: string): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(id);
  if (!oid) throw new HttpError(404, 'Robot not found');

  const existing = await ctx.db.collection('robots').findOne({ _id: oid });
  if (!existing) throw new HttpError(404, 'Robot not found');
  if (existing.ownerId !== ctx.userId) {
    throw new HttpError(403, 'You do not own this robot');
  }
  await ctx.db.collection('robots').deleteOne({ _id: oid });
  return jsonResponse({ deleted: true });
}

export async function handleToggleLikeRobot(ctx: ApiContext, id: string): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const oid = toObjectId(id);
  if (!oid) throw new HttpError(404, 'Robot not found');

  const doc = await ctx.db.collection('robots').findOne({ _id: oid });
  if (!doc) throw new HttpError(404, 'Robot not found');
  const robot = mapMongoRobot(doc);
  if (!robot.isPublished && robot.ownerId !== ctx.userId) {
    throw new HttpError(403, 'Access denied to private robot design');
  }

  const now = new Date();
  const robotsCol = ctx.db.collection('robots');
  const unlikedDoc = await robotsCol.findOneAndUpdate(
    { _id: oid, likedBy: ctx.userId },
    {
      $pull: { likedBy: ctx.userId } as unknown as Record<string, never>,
      $inc: { likes: -1 },
      $set: { updatedAt: now },
    },
    { returnDocument: 'after' }
  );

  if (unlikedDoc) {
    if ((unlikedDoc.likes ?? 0) < 0) {
      await robotsCol.updateOne({ _id: oid, likes: { $lt: 0 } }, { $set: { likes: 0 } });
      unlikedDoc.likes = 0;
    }
    return jsonResponse({ robot: mapMongoRobot(unlikedDoc), liked: false });
  }

  const likedDoc = await robotsCol.findOneAndUpdate(
    { _id: oid, likedBy: { $ne: ctx.userId } },
    {
      $addToSet: { likedBy: ctx.userId },
      $inc: { likes: 1 },
      $set: { updatedAt: now },
    },
    { returnDocument: 'after' }
  );
  if (likedDoc) {
    return jsonResponse({ robot: mapMongoRobot(likedDoc), liked: true });
  }

  const latest = await robotsCol.findOne({ _id: oid });
  return jsonResponse({
    robot: latest ? mapMongoRobot(latest) : robot,
    liked: Boolean(latest?.likedBy?.includes?.(ctx.userId)),
  });
}

export async function handleCloneRobot(ctx: ApiContext, id: string): Promise<Response> {
  if (!ctx.userId) throw new HttpError(401, 'Unauthorized');
  const sourceOid = toObjectId(id);
  const userOid = toObjectId(ctx.userId);
  if (!sourceOid || !userOid) throw new HttpError(404, 'Source robot not found');

  const [sourceDoc, userDoc] = await Promise.all([
    ctx.db.collection('robots').findOne({ _id: sourceOid }),
    ctx.db.collection('users').findOne({ _id: userOid }),
  ]);
  if (!sourceDoc) throw new HttpError(404, 'Source robot not found');
  if (!userDoc) throw new HttpError(404, 'User not found');

  const source = mapMongoRobot(sourceDoc);
  if (!source.isPublished && source.ownerId !== ctx.userId) {
    throw new HttpError(403, 'Cannot clone a private robot');
  }
  const user = mapMongoUser(userDoc);

  await ctx.db.collection('robots').updateOne({ _id: sourceOid }, { $inc: { clonesCount: 1 } });

  const now = new Date();
  const clonedInsert = {
    ownerId: user.id,
    ownerUsername: user.username,
    name: `${source.name} Remix`,
    description: source.description,
    chassisType: source.chassisType,
    components: source.components,
    appearance: source.appearance,
    stats: source.stats,
    program: source.program,
    isPublished: false,
    likes: 0,
    likedBy: [] as string[],
    clonesCount: 0,
    remixedFromId: source.id,
    createdAt: now,
    updatedAt: now,
  };
  const res = await ctx.db.collection('robots').insertOne(clonedInsert);
  const cloned = mapMongoRobot({ ...clonedInsert, _id: res.insertedId });
  const gamification = await awardXpAndCheckProgress(ctx.db, user.id, 20, { robotCreated: true });
  return jsonResponse({ robot: cloned, gamification }, 201);
}
