import { Response, NextFunction } from 'express';
import {
  APPEARANCE_PRESETS,
  calculateRobotStats,
  createRobotSchema,
  isAdminEmail,
  PREMIUM_PART_IDS,
  RobotDesign,
  updateRobotSchema,
} from '@doombot/shared';
import { AuthRequest } from '../middleware/authMiddleware';
import { dataStore } from '../services/dataStore';
import { awardXpAndCheckProgress } from '../services/gamificationService';

const DEFAULT_PROGRAM = {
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

export async function listMyRobots(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const robots = await dataStore.listRobotsByOwner(req.userId);
    res.json({ robots });
  } catch (err) {
    next(err);
  }
}

export async function listExploreRobots(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    let robots = await dataStore.listPublishedRobots();
    const q = String(req.query.q || '').toLowerCase().trim();
    const chassis = String(req.query.chassis || '').trim();
    const sort = String(req.query.sort || 'popular');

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

    res.json({ robots });
  } catch (err) {
    next(err);
  }
}

export async function getRobot(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const robot = await dataStore.findRobotById(req.params.id);
    if (!robot) return res.status(404).json({ message: 'Robot not found' });
    if (!robot.isPublished && robot.ownerId !== req.userId) {
      return res.status(403).json({ message: 'Access denied to private robot design' });
    }
    res.json({ robot });
  } catch (err) {
    next(err);
  }
}

export async function createRobot(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const parsed = createRobotSchema.parse(req.body);
    const usesApexParts =
      PREMIUM_PART_IDS.includes(parsed.chassisType) ||
      parsed.components.some((c) => PREMIUM_PART_IDS.includes(c.componentId));
    if (usesApexParts && !user.entitlements?.apexParts && !isAdminEmail(user.email)) {
      return res.status(403).json({
        message: 'Apex Parts Pack (₹99) required to save or equip premium parts.',
      });
    }
    const stats = calculateRobotStats(parsed.chassisType, parsed.components);
    const appearance = parsed.appearance || APPEARANCE_PRESETS[0].appearance;
    const program = parsed.program
      ? {
          workspaceJson: parsed.program.workspaceJson,
          compiled: parsed.program.compiled,
          updatedAt: new Date().toISOString(),
        }
      : DEFAULT_PROGRAM;

    const robot = await dataStore.createRobot({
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
      likes: 0,
      likedBy: [],
      clonesCount: 0,
    });

    await dataStore.addActivity(user.id, {
      type: 'robot_created',
      title: `Built ${robot.name}`,
      subtitle: `Performance Score: ${robot.stats.performanceScore}`,
      xp: 40,
    });

    const progress = await awardXpAndCheckProgress(user.id, 40, {
      robotCreated: true,
      robotPublished: robot.isPublished,
    });

    res.status(201).json({ robot, gamification: progress });
  } catch (err) {
    next(err);
  }
}

export async function updateRobot(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const existing = await dataStore.findRobotById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Robot not found' });
    if (existing.ownerId !== req.userId) {
      return res.status(403).json({ message: 'You do not own this robot' });
    }

    const parsed = updateRobotSchema.parse(req.body);
    const { program: parsedProgram, ...restParsed } = parsed;
    const chassisType = parsed.chassisType ?? existing.chassisType;
    const components = parsed.components ?? existing.components;
    const usesApexParts =
      PREMIUM_PART_IDS.includes(chassisType) ||
      components.some((c) => PREMIUM_PART_IDS.includes(c.componentId));
    if (usesApexParts) {
      const owner = await dataStore.findUserById(req.userId);
      if (!owner?.entitlements?.apexParts && !isAdminEmail(owner?.email)) {
        return res.status(403).json({
          message: 'Apex Parts Pack (₹99) required to save or equip premium parts.',
        });
      }
    }
    const stats = calculateRobotStats(chassisType, components);

    const patch: Partial<RobotDesign> = {
      ...restParsed,
      chassisType,
      components,
      stats,
    };

    if (parsedProgram) {
      patch.program = {
        workspaceJson: parsedProgram.workspaceJson,
        compiled: parsedProgram.compiled,
        updatedAt: new Date().toISOString(),
      };
    }

    const updated = await dataStore.updateRobot(existing.id, patch);

    let gamification = null;
    if (parsedProgram && parsedProgram.compiled?.onStart?.length > 0 && !existing.compileXpAwarded) {
      const claimed = await dataStore.claimRobotCompileXp(existing.id);
      if (claimed) {
        gamification = await awardXpAndCheckProgress(req.userId, 15, { programCompiled: true });
      }
    }
    if (parsed.isPublished && !existing.isPublished) {
      await dataStore.addActivity(req.userId, {
        type: 'robot_published',
        title: `Published ${updated?.name}`,
        subtitle: 'Shared blueprint to Community Explore',
        xp: 50,
      });
      gamification = await awardXpAndCheckProgress(req.userId, 50, { robotPublished: true });
    }

    res.json({ robot: updated, gamification });
  } catch (err) {
    next(err);
  }
}

export async function deleteRobot(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const existing = await dataStore.findRobotById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Robot not found' });
    if (existing.ownerId !== req.userId) {
      return res.status(403).json({ message: 'You do not own this robot' });
    }
    await dataStore.deleteRobot(existing.id);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
}

export async function toggleLikeRobot(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const robot = await dataStore.findRobotById(req.params.id);
    if (!robot) return res.status(404).json({ message: 'Robot not found' });
    if (!robot.isPublished && robot.ownerId !== req.userId) {
      return res.status(403).json({ message: 'Access denied to private robot design' });
    }

    const result = await dataStore.toggleRobotLike(robot.id, req.userId);
    res.json({ robot: result.robot, liked: result.liked });
  } catch (err) {
    next(err);
  }
}

export async function cloneRobot(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    if (!req.userId) return res.status(401).json({ message: 'Unauthorized' });
    const source = await dataStore.findRobotById(req.params.id);
    if (!source) return res.status(404).json({ message: 'Source robot not found' });
    if (!source.isPublished && source.ownerId !== req.userId) {
      return res.status(403).json({ message: 'Cannot clone a private robot' });
    }
    const user = await dataStore.findUserById(req.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    await dataStore.incrementRobotClones(source.id);

    const cloned = await dataStore.createRobot({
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
      likedBy: [],
      clonesCount: 0,
      remixedFromId: source.id,
    });

    const gamification = await awardXpAndCheckProgress(user.id, 20, { robotCreated: true });
    res.status(201).json({ robot: cloned, gamification });
  } catch (err) {
    next(err);
  }
}
