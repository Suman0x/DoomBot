export interface StudioPresetTemplate {
  id: string;
  name: string;
  tag: string;
  desc: string;
  json: Record<string, unknown>;
}

interface BlockNode {
  type: string;
  id: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block: BlockNode }>;
  next?: { block: BlockNode };
}

function chainBlocks(blocks: BlockNode[]): BlockNode | undefined {
  if (blocks.length === 0) return undefined;
  for (let i = 0; i < blocks.length - 1; i++) {
    blocks[i].next = { block: blocks[i + 1] };
  }
  return blocks[0];
}

function makeBlockIdFactory(seed = Date.now().toString(36)) {
  let localCounter = 0;
  return (prefix = 'b') => `${prefix}_${seed}_${++localCounter}`;
}

export const STUDIO_PRESETS: StudioPresetTemplate[] = [
  {
    id: 'brawler',
    name: 'Aggressive Brawler',
    tag: 'Arena AI',
    desc: 'Chases rival at 95% speed, fires primary weapon up close, and activates ability when ready.',
    json: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'doombot_when_start',
            id: 'br_start',
            x: 36,
            y: 36,
            next: {
              block: {
                type: 'doombot_forever',
                id: 'br_loop',
                inputs: {
                  DO: {
                    block: chainBlocks([
                      { type: 'doombot_chase_enemy', id: 'br_chase', fields: { SPEED: 95 } },
                      {
                        type: 'doombot_if',
                        id: 'br_if_hit',
                        inputs: {
                          COND: { block: { type: 'doombot_enemy_within', id: 'br_within', fields: { DIST: 170 } } },
                          THEN: {
                            block: chainBlocks([
                              { type: 'doombot_strike', id: 'br_strike' },
                              {
                                type: 'doombot_if',
                                id: 'br_if_ab',
                                inputs: {
                                  COND: { block: { type: 'doombot_ability_ready', id: 'br_ready' } },
                                  THEN: { block: { type: 'doombot_activate_ability', id: 'br_ab' } },
                                },
                              },
                            ])!,
                          },
                        },
                      },
                      { type: 'doombot_wait', id: 'br_wait', fields: { SECONDS: 0.08 } },
                    ])!,
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'strafer',
    name: 'Circle Strafer',
    tag: 'Arena AI',
    desc: 'Orbits sideways around the enemy while keeping aim locked and triggering evasion below 45% HP.',
    json: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'doombot_when_start',
            id: 'cs_start',
            x: 36,
            y: 36,
            next: {
              block: {
                type: 'doombot_forever',
                id: 'cs_loop',
                inputs: {
                  DO: {
                    block: chainBlocks([
                      { type: 'doombot_orbit_enemy', id: 'cs_orb', fields: { DIR: 'RIGHT' } },
                      {
                        type: 'doombot_if',
                        id: 'cs_if_fire',
                        inputs: {
                          COND: { block: { type: 'doombot_enemy_within', id: 'cs_w', fields: { DIST: 230 } } },
                          THEN: { block: { type: 'doombot_strike', id: 'cs_fire' } },
                        },
                      },
                      {
                        type: 'doombot_if',
                        id: 'cs_if_hp',
                        inputs: {
                          COND: { block: { type: 'doombot_hp_below', id: 'cs_hp', fields: { PCT: 45 } } },
                          THEN: { block: { type: 'doombot_activate_ability', id: 'cs_ab' } },
                        },
                      },
                      { type: 'doombot_wait', id: 'cs_wait', fields: { SECONDS: 0.08 } },
                    ])!,
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'sniper',
    name: 'Laser Sniper / Kiter',
    tag: 'Ranged',
    desc: 'Keeps aim locked at medium range, retreats if enemy gets too close, and fires within 320px.',
    json: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'doombot_when_start',
            id: 'sn_start',
            x: 36,
            y: 36,
            next: {
              block: {
                type: 'doombot_forever',
                id: 'sn_loop',
                inputs: {
                  DO: {
                    block: chainBlocks([
                      { type: 'doombot_face_enemy', id: 'sn_face' },
                      {
                        type: 'doombot_if_else',
                        id: 'sn_if_close',
                        inputs: {
                          COND: { block: { type: 'doombot_enemy_within', id: 'sn_c', fields: { DIST: 135 } } },
                          THEN: { block: { type: 'doombot_retreat_enemy', id: 'sn_ret' } },
                          ELSE: {
                            block: {
                              type: 'doombot_if',
                              id: 'sn_if_range',
                              inputs: {
                                COND: { block: { type: 'doombot_enemy_within', id: 'sn_r', fields: { DIST: 320 } } },
                                THEN: { block: { type: 'doombot_strike', id: 'sn_fire' } },
                              },
                            },
                          },
                        },
                      },
                      { type: 'doombot_wait', id: 'sn_wait', fields: { SECONDS: 0.08 } },
                    ])!,
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'sumo',
    name: 'Sumo Center Guard',
    tag: 'Sumo / King',
    desc: 'Controls the center ring and charges rivals that enter striking range.',
    json: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'doombot_when_start',
            id: 'sm_start',
            x: 36,
            y: 36,
            next: {
              block: {
                type: 'doombot_forever',
                id: 'sm_loop',
                inputs: {
                  DO: {
                    block: chainBlocks([
                      {
                        type: 'doombot_if_else',
                        id: 'sm_if_cen',
                        inputs: {
                          COND: {
                            block: {
                              type: 'doombot_compare',
                              id: 'sm_cmp',
                              fields: { OP: 'GT' },
                              inputs: {
                                A: { block: { type: 'doombot_arena_center_dist', id: 'sm_cd' } },
                                B: { block: { type: 'doombot_number', id: 'sm_n', fields: { VALUE: 155 } } },
                              },
                            },
                          },
                          THEN: { block: { type: 'doombot_hold_center', id: 'sm_hold' } },
                          ELSE: { block: { type: 'doombot_chase_enemy', id: 'sm_ch', fields: { SPEED: 100 } } },
                        },
                      },
                      {
                        type: 'doombot_if',
                        id: 'sm_hit',
                        inputs: {
                          COND: { block: { type: 'doombot_enemy_within', id: 'sm_w', fields: { DIST: 140 } } },
                          THEN: {
                            block: chainBlocks([
                              { type: 'doombot_strike', id: 'sm_str' },
                              { type: 'doombot_activate_ability', id: 'sm_ab' },
                            ])!,
                          },
                        },
                      },
                      { type: 'doombot_wait', id: 'sm_wait', fields: { SECONDS: 0.08 } },
                    ])!,
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'obstacle',
    name: 'Obstacle Patrol',
    tag: 'Navigation',
    desc: 'Steers around walls smoothly using Left and Right proximity sensors.',
    json: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'doombot_when_start',
            id: 'ob_start',
            x: 36,
            y: 36,
            next: {
              block: {
                type: 'doombot_forever',
                id: 'ob_loop',
                inputs: {
                  DO: {
                    block: chainBlocks([
                      {
                        type: 'doombot_if_else',
                        id: 'ob_if',
                        inputs: {
                          COND: { block: { type: 'doombot_obstacle_detected', id: 'ob_det' } },
                          THEN: {
                            block: {
                              type: 'doombot_if_else',
                              id: 'ob_lr',
                              inputs: {
                                COND: {
                                  block: {
                                    type: 'doombot_compare',
                                    id: 'ob_cmp',
                                    fields: { OP: 'GT' },
                                    inputs: {
                                      A: { block: { type: 'doombot_distance_left', id: 'ob_l' } },
                                      B: { block: { type: 'doombot_distance_right', id: 'ob_r' } },
                                    },
                                  },
                                },
                                THEN: { block: { type: 'doombot_turn_left', id: 'ob_tl', fields: { ANGLE: 55 } } },
                                ELSE: { block: { type: 'doombot_turn_right', id: 'ob_tr', fields: { ANGLE: 55 } } },
                              },
                            },
                          },
                          ELSE: { block: { type: 'doombot_move_forward', id: 'ob_fwd', fields: { SPEED: 82 } } },
                        },
                      },
                      { type: 'doombot_wait', id: 'ob_wait', fields: { SECONDS: 0.1 } },
                    ])!,
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
];

/**
 * Compiles plain-English instructions into a ready-to-run Blockly workspace JSON.
 */
export function buildWorkspaceFromDescription(prompt: string): {
  summary: string;
  workspaceJson: Record<string, unknown>;
} {
  const bid = makeBlockIdFactory();
  const p = prompt.toLowerCase();
  const distMatch = p.match(/(\d+)\s*px/);
  const hpMatch = p.match(/(?:hp|health|hull)\s*(?:below|under|<|<=)?\s*(\d+)/);
  const speedMatch = p.match(/speed\s*(\d+)/);

  const attackDist = distMatch ? Math.max(50, Math.min(450, Number(distMatch[1]))) : p.includes('laser') || p.includes('sniper') ? 300 : 175;
  const lowHpPct = hpMatch ? Math.max(10, Math.min(90, Number(hpMatch[1]))) : 45;
  const speedPct = speedMatch ? Math.max(30, Math.min(100, Number(speedMatch[1]))) : 92;

  const loopStatements: BlockNode[] = [];
  const actions: string[] = [];

  if (p.includes('circle') || p.includes('orbit') || p.includes('strafe')) {
    const dir = p.includes('left') ? 'LEFT' : 'RIGHT';
    loopStatements.push({ type: 'doombot_orbit_enemy', id: bid('orb'), fields: { DIR: dir } });
    actions.push(`circle-strafe ${dir.toLowerCase()}`);
  } else if (p.includes('center') || p.includes('sumo') || p.includes('king')) {
    loopStatements.push({ type: 'doombot_hold_center', id: bid('cen') });
    actions.push('hold arena center');
  } else if (p.includes('retreat') || p.includes('evade') || p.includes('kiter') || p.includes('keep distance')) {
    loopStatements.push({ type: 'doombot_face_enemy', id: bid('face') });
    loopStatements.push({
      type: 'doombot_if',
      id: bid('if_ev'),
      inputs: {
        COND: { block: { type: 'doombot_enemy_within', id: bid('ew_ev'), fields: { DIST: 130 } } },
        THEN: { block: { type: 'doombot_retreat_enemy', id: bid('ret') } },
      },
    });
    actions.push('aim + evade when close');
  } else if (p.includes('patrol') || p.includes('obstacle') || p.includes('wall') || p.includes('maze')) {
    const obstaclePreset = STUDIO_PRESETS.find((t) => t.id === 'obstacle') ?? STUDIO_PRESETS[0];
    return {
      summary: 'Obstacle Patrol (sensor avoidance loop)',
      workspaceJson: obstaclePreset.json,
    };
  } else {
    loopStatements.push({ type: 'doombot_chase_enemy', id: bid('chs'), fields: { SPEED: speedPct } });
    actions.push(`chase enemy at ${speedPct}%`);
  }

  if (
    p.includes('fire') ||
    p.includes('shoot') ||
    p.includes('attack') ||
    p.includes('strike') ||
    p.includes('combat') ||
    p.includes('fight') ||
    p.includes('laser') ||
    p.includes('ram')
  ) {
    loopStatements.push({
      type: 'doombot_if',
      id: bid('if_atk'),
      inputs: {
        COND: { block: { type: 'doombot_enemy_within', id: bid('ew_atk'), fields: { DIST: attackDist } } },
        THEN: { block: { type: 'doombot_strike', id: bid('stk') } },
      },
    });
    actions.push(`strike within ${attackDist}px`);
  }

  if (p.includes('ability') || p.includes('dash') || p.includes('shield') || p.includes('brace') || p.includes('emp') || hpMatch) {
    const abCond: BlockNode =
      hpMatch || p.includes('low hp')
        ? { type: 'doombot_hp_below', id: bid('hp_b'), fields: { PCT: lowHpPct } }
        : { type: 'doombot_ability_ready', id: bid('ab_r') };
    loopStatements.push({
      type: 'doombot_if',
      id: bid('if_ab'),
      inputs: {
        COND: { block: abCond },
        THEN: { block: { type: 'doombot_activate_ability', id: bid('ab') } },
      },
    });
    actions.push(hpMatch ? `trigger ability below ${lowHpPct}% HP` : 'use tactical ability when ready');
  }

  if (!hpMatch && (p.includes('retreat') || p.includes('back away')) && !p.includes('keep distance')) {
    loopStatements.push({
      type: 'doombot_if',
      id: bid('if_low_ret'),
      inputs: {
        COND: { block: { type: 'doombot_hp_below', id: bid('hp_ret'), fields: { PCT: lowHpPct } } },
        THEN: { block: { type: 'doombot_retreat_enemy', id: bid('ret2') } },
      },
    });
    actions.push(`evade below ${lowHpPct}% HP`);
  }

  loopStatements.push({ type: 'doombot_wait', id: bid('wt'), fields: { SECONDS: 0.08 } });

  const workspaceJson: Record<string, unknown> = {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'doombot_when_start',
          id: bid('start'),
          x: 36,
          y: 36,
          next: {
            block: {
              type: 'doombot_forever',
              id: bid('loop'),
              inputs: {
                DO: { block: chainBlocks(loopStatements)! },
              },
            },
          },
        },
      ],
    },
  };

  return {
    summary: `Built blocks: ${actions.join(' • ')}`,
    workspaceJson,
  };
}

export interface StudioSnippetTemplate {
  id: string;
  label: string;
  desc: string;
  attachTo: 'loop' | 'obstacle';
  buildBlock: (weaponRangePx: number) => Record<string, unknown>;
}

export const STUDIO_SNIPPETS: StudioSnippetTemplate[] = [
  {
    id: 'attack_in_range',
    label: '+ Attack Rule',
    desc: 'Strike whenever enemy enters your weapon range',
    attachTo: 'loop',
    buildBlock: (weaponRangePx) => {
      const bid = makeBlockIdFactory();
      return {
        type: 'doombot_if',
        id: bid('sn_if_atk'),
        inputs: {
          COND: {
            block: {
              type: 'doombot_enemy_within',
              id: bid('sn_ew'),
              fields: { DIST: Math.max(60, Math.min(450, Math.round(weaponRangePx * 0.9))) },
            },
          },
          THEN: { block: { type: 'doombot_strike', id: bid('sn_stk') } },
        },
      };
    },
  },
  {
    id: 'emergency_ability',
    label: '+ Low-HP Ability',
    desc: 'Trigger your tactical ability when HP drops below 45%',
    attachTo: 'loop',
    buildBlock: () => {
      const bid = makeBlockIdFactory();
      return {
        type: 'doombot_if',
        id: bid('sn_if_hp'),
        inputs: {
          COND: { block: { type: 'doombot_hp_below', id: bid('sn_hp'), fields: { PCT: 45 } } },
          THEN: { block: { type: 'doombot_activate_ability', id: bid('sn_ab') } },
        },
      };
    },
  },
  {
    id: 'obstacle_avoid',
    label: '+ Wall Dodge',
    desc: 'Add "when obstacle detected" reverse & turn reaction',
    attachTo: 'obstacle',
    buildBlock: () => {
      const bid = makeBlockIdFactory();
      return {
        type: 'doombot_when_obstacle',
        id: bid('sn_obs'),
        x: 340,
        y: 36,
        next: {
          block: chainBlocks([
            { type: 'doombot_move_backward', id: bid('sn_bk'), fields: { SPEED: 75 } },
            { type: 'doombot_turn_right', id: bid('sn_tr'), fields: { ANGLE: 95 } },
          ]),
        },
      };
    },
  },
];
