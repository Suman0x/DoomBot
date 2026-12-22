import crypto from 'crypto';
import {
  buildCustomRobotBlueprint,
  calculateRobotStats,
  CompiledRobotProgram,
  COMPONENT_CATALOG,
  PlacedComponent,
  resolveRobotAbility,
  resolveRobotWeapon,
  RobotDesign,
} from '@doombot/shared';
import { env } from '../config/env';

const AI_CACHE_TTL_MS = 2 * 60 * 1000;
const AI_CACHE_MAX_ENTRIES = 100;
const aiResponseCache = new Map<string, { value: string; expiresAt: number }>();

function sanitizeText(val: unknown, maxLen: number, allowNewlines = false): string {
  const raw = typeof val === 'string' ? val : String(val ?? '');
  const stripped = allowNewlines
    ? raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    : raw.replace(/[\x00-\x1F\x7F]/g, ' ');
  return stripped.trim().slice(0, maxLen);
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function makeCacheKey(model: string, systemPrompt: string, userPrompt: string, jsonMode: boolean): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([model, jsonMode, systemPrompt, userPrompt]))
    .digest('hex');
}

function getCachedAi(key: string): string | null {
  const hit = aiResponseCache.get(key);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    aiResponseCache.delete(key);
    return null;
  }
  return hit.value;
}

function setCachedAi(key: string, value: string): void {
  const now = Date.now();
  for (const [k, v] of aiResponseCache.entries()) {
    if (now >= v.expiresAt) aiResponseCache.delete(k);
  }
  while (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = aiResponseCache.keys().next().value;
    if (oldestKey === undefined) break;
    aiResponseCache.delete(oldestKey);
  }
  aiResponseCache.set(key, { value, expiresAt: now + AI_CACHE_TTL_MS });
}

export interface AssistantResponse {
  reply: string;
  source: 'ai' | 'engineering-engine';
  suggestedChassis?: string;
  suggestedComponents?: PlacedComponent[];
  suggestedProgram?: {
    workspaceJson: Record<string, unknown>;
    compiled: CompiledRobotProgram;
  };
  tips: string[];
}

function buildMazePreset(): {
  chassis: string;
  components: PlacedComponent[];
  program: { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram };
} {
  const components: PlacedComponent[] = [
    { instanceId: 'ai_wl', componentId: 'move_standard_wheel', slotId: 'slot_wl', x: -58, y: 0, rotation: 0 },
    { instanceId: 'ai_wr', componentId: 'move_standard_wheel', slotId: 'slot_wr', x: 58, y: 0, rotation: 0 },
    { instanceId: 'ai_us', componentId: 'sensor_ultrasonic', slotId: 'slot_front', x: 0, y: -64, rotation: 0 },
    { instanceId: 'ai_bat', componentId: 'add_battery_lipo', slotId: 'slot_rear', x: 0, y: 64, rotation: 0 },
  ];
  const compiled: CompiledRobotProgram = {
    version: 1,
    onStart: [
      {
        id: 'ai_loop',
        type: 'FOREVER',
        body: [
          {
            id: 'ai_if',
            type: 'IF',
            condition: {
              kind: 'COMPARE',
              left: { kind: 'SENSOR_DISTANCE' },
              op: 'LT',
              right: { kind: 'NUMBER', value: 85 },
            },
            thenBranch: [
              { id: 'ai_tr', type: 'TURN_RIGHT', angle: 90 },
              { id: 'ai_wt', type: 'WAIT', seconds: 0.3 },
            ],
            elseBranch: [{ id: 'ai_fw', type: 'MOVE_FORWARD', speed: 75 }],
          },
        ],
      },
    ],
    onObstacle: [{ id: 'ai_obs_b', type: 'MOVE_BACKWARD', speed: 45 }, { id: 'ai_obs_t', type: 'TURN_RIGHT', angle: 75 }],
    onLowBattery: [{ id: 'ai_low', type: 'SET_MOTOR_SPEED', speed: 50 }],
    variables: [],
    blockCount: 7,
  };
  const workspaceJson = {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'doombot_when_start',
          id: 'ai_blk_start',
          x: 32,
          y: 32,
          next: {
            block: {
              type: 'doombot_forever',
              id: 'ai_blk_forever',
              inputs: {
                DO: {
                  block: {
                    type: 'doombot_if_else',
                    id: 'ai_blk_if',
                    inputs: {
                      COND: {
                        block: {
                          type: 'doombot_compare',
                          id: 'ai_blk_cmp',
                          fields: { OP: 'LT' },
                          inputs: {
                            A: { block: { type: 'doombot_distance', id: 'ai_blk_dist' } },
                            B: { block: { type: 'doombot_number', id: 'ai_blk_num', fields: { VALUE: 85 } } },
                          },
                        },
                      },
                      THEN: {
                        block: {
                          type: 'doombot_turn_right',
                          id: 'ai_blk_turn',
                          fields: { ANGLE: 90 },
                          next: {
                            block: { type: 'doombot_wait', id: 'ai_blk_wait', fields: { SECONDS: 0.3 } },
                          },
                        },
                      },
                      ELSE: {
                        block: { type: 'doombot_move_forward', id: 'ai_blk_fwd', fields: { SPEED: 75 } },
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
  };
  return { chassis: 'body_basic', components, program: { workspaceJson, compiled } };
}

function buildSpeedPreset(): {
  chassis: string;
  components: PlacedComponent[];
  program: { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram };
} {
  const components: PlacedComponent[] = [
    { instanceId: 'sp_wl', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -54, y: 12, rotation: 0 },
    { instanceId: 'sp_wr', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 54, y: 12, rotation: 0 },
    { instanceId: 'sp_ir', componentId: 'sensor_infrared', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
    { instanceId: 'sp_fin', componentId: 'add_gyro_fin', slotId: 'slot_rear', x: 0, y: 66, rotation: 0 },
  ];
  const compiled: CompiledRobotProgram = {
    version: 1,
    onStart: [
      { id: 'sp_spd', type: 'SET_MOTOR_SPEED', speed: 100 },
      {
        id: 'sp_loop',
        type: 'FOREVER',
        body: [
          {
            id: 'sp_if',
            type: 'IF',
            condition: { kind: 'OBSTACLE_DETECTED' },
            thenBranch: [{ id: 'sp_tl', type: 'TURN_LEFT', angle: 45 }],
            elseBranch: [{ id: 'sp_fw', type: 'MOVE_FORWARD', speed: 100 }],
          },
        ],
      },
    ],
    onObstacle: [],
    onLowBattery: [],
    variables: [],
    blockCount: 6,
  };
  const workspaceJson = {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'doombot_when_start',
          id: 'sp_blk_start',
          x: 32,
          y: 32,
          next: {
            block: {
              type: 'doombot_set_speed',
              id: 'sp_blk_spd',
              fields: { SPEED: 100 },
              next: {
                block: {
                  type: 'doombot_forever',
                  id: 'sp_blk_forever',
                  inputs: {
                    DO: {
                      block: {
                        type: 'doombot_if_else',
                        id: 'sp_blk_if',
                        inputs: {
                          COND: { block: { type: 'doombot_obstacle_detected', id: 'sp_blk_obs' } },
                          THEN: { block: { type: 'doombot_turn_left', id: 'sp_blk_turn', fields: { ANGLE: 45 } } },
                          ELSE: { block: { type: 'doombot_move_forward', id: 'sp_blk_fwd', fields: { SPEED: 100 } } },
                        },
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
  };
  return { chassis: 'body_racing', components, program: { workspaceJson, compiled } };
}

function buildBattlePreset(): {
  chassis: string;
  components: PlacedComponent[];
  program: { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram };
} {
  const components: PlacedComponent[] = [
    { instanceId: 'bt_wl', componentId: 'move_tank_tracks', slotId: 'slot_wl', x: -66, y: 4, rotation: 0 },
    { instanceId: 'bt_wr', componentId: 'move_tank_tracks', slotId: 'slot_wr', x: 66, y: 4, rotation: 0 },
    { instanceId: 'bt_arm', componentId: 'add_armor_plate', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
    { instanceId: 'bt_tch', componentId: 'sensor_touch', slotId: 'slot_front', x: 0, y: -62, rotation: 0 },
    { instanceId: 'bt_bat', componentId: 'add_battery_lipo', slotId: 'slot_rear', x: 0, y: 74, rotation: 0 },
  ];
  const compiled: CompiledRobotProgram = {
    version: 1,
    onStart: [
      {
        id: 'bt_loop',
        type: 'FOREVER',
        body: [
          {
            id: 'bt_if',
            type: 'IF',
            condition: { kind: 'TOUCH_ACTIVATED' },
            thenBranch: [{ id: 'bt_push', type: 'MOVE_FORWARD', speed: 100 }],
            elseBranch: [
              { id: 'bt_scan', type: 'TURN_RIGHT', angle: 25 },
              { id: 'bt_adv', type: 'MOVE_FORWARD', speed: 85 },
            ],
          },
        ],
      },
    ],
    onObstacle: [],
    onLowBattery: [],
    variables: [],
    blockCount: 6,
  };
  const workspaceJson = {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'doombot_when_start',
          id: 'bt_blk_start',
          x: 32,
          y: 32,
          next: {
            block: {
              type: 'doombot_forever',
              id: 'bt_blk_forever',
              inputs: {
                DO: {
                  block: {
                    type: 'doombot_if_else',
                    id: 'bt_blk_if',
                    inputs: {
                      COND: { block: { type: 'doombot_touch_activated', id: 'bt_blk_tch' } },
                      THEN: { block: { type: 'doombot_move_forward', id: 'bt_blk_fwd1', fields: { SPEED: 100 } } },
                      ELSE: {
                        block: {
                          type: 'doombot_turn_right',
                          id: 'bt_blk_turn',
                          fields: { ANGLE: 25 },
                          next: {
                            block: { type: 'doombot_move_forward', id: 'bt_blk_fwd2', fields: { SPEED: 85 } },
                          },
                        },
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
  };
  return { chassis: 'body_heavy', components, program: { workspaceJson, compiled } };
}

async function callGeminiApi(
  systemPrompt: string,
  userPrompt: string,
  maxOutputTokens = 400,
  jsonMode = false
): Promise<string | null> {
  if (!env.GEMINI_API_KEY) return null;
  const models = env.geminiModels.length > 0 ? env.geminiModels : ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];
  const cacheKey = makeCacheKey(models.join(','), systemPrompt, userPrompt, jsonMode);
  const cached = getCachedAi(cacheKey);
  if (cached !== null) return cached;

  for (const model of models) {
    try {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            maxOutputTokens,
            temperature: jsonMode ? 0.2 : 0.65,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) {
        console.warn(`[AI] Gemini model ${model} responded ${resp.status}; trying next or fallback.`);
        continue;
      }
      const data: any = await resp.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        const text = parts.map((p: any) => p?.text || '').join('').trim();
        if (text) {
          setCachedAi(cacheKey, text);
          return text;
        }
      }
    } catch (err) {
      console.warn(`[AI] Gemini (${model}) request failed:`, (err as Error).message);
    }
  }
  return null;
}

export async function synthesizeStudioStrategy(
  prompt: string,
  robot?: RobotDesign | null
): Promise<{ normalizedPrompt: string; summary: string; source: 'gemini' | 'engineering-engine' }> {
  const safePrompt = sanitizeText(prompt, 1200);
  const safeRobotName = robot ? sanitizeText(robot.name, 60) : '';
  const weapon = robot ? resolveRobotWeapon(robot.chassisType, robot.components) : null;
  const ability = robot ? resolveRobotAbility(robot.chassisType, robot.components) : null;
  const sys = `You convert user robot combat tactics into ONE concise canonical directive line for DoomBot's Blockly compiler.
Reply ONLY with valid JSON: {"movement":"chase|orbit_left|orbit_right|hold_center|retreat|patrol","speed":30-100,"strikeRangePx":75-550,"useAbility":true|false,"hpBelowPct":15-85,"summary":"short 3-6 word tactic title"}.
Robot context: ${robot ? `${safeRobotName}, chassis=${robot.chassisType}, weapon=${weapon?.label} (range ${weapon?.rangePx}px), ability=${ability?.label}, speed=${robot.stats.speed}, sensorRange=${robot.stats.sensorRange}` : 'standard bot'}. Make sure strikeRangePx fits the equipped weapon range.`;

  const raw = await callGeminiApi(sys, safePrompt, 200, true);
  if (raw) {
    try {
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {
        movement?: string;
        speed?: number;
        strikeRangePx?: number;
        useAbility?: boolean;
        hpBelowPct?: number;
        summary?: string;
      };
      const parts: string[] = [];
      if (parsed.movement === 'orbit_left') parts.push('circle strafe left');
      else if (parsed.movement === 'orbit_right') parts.push('circle strafe right');
      else if (parsed.movement === 'hold_center') parts.push('hold center sumo');
      else if (parsed.movement === 'retreat') parts.push('retreat kiter');
      else if (parsed.movement === 'patrol') parts.push('obstacle patrol wall');
      else parts.push(`chase enemy speed ${Math.max(30, Math.min(100, Number(parsed.speed) || 90))}`);

      const range = Math.max(70, Math.min(550, Number(parsed.strikeRangePx) || (weapon?.rangePx ? Math.min(450, Math.round(weapon.rangePx * 0.9)) : 180)));
      parts.push(`fire within ${range}px`);
      if (parsed.useAbility !== false) {
        const hp = Math.max(15, Math.min(85, Number(parsed.hpBelowPct) || 50));
        parts.push(`use ability hp below ${hp}`);
      }
      return {
        normalizedPrompt: parts.join(', '),
        summary: parsed.summary || 'Gemini AI Tactic',
        source: 'gemini',
      };
    } catch {
      // Fall through cleanly
    }
  }
  return {
    normalizedPrompt: prompt,
    summary: 'Compiled from prompt',
    source: 'engineering-engine',
  };
}

export async function generateAssistantAdvice(prompt: string, robot?: RobotDesign | null): Promise<AssistantResponse> {
  const safePrompt = sanitizeText(prompt, 1200);
  const safeRobotName = robot ? sanitizeText(robot.name, 60) : '';
  const lower = safePrompt.toLowerCase();
  const catalogIds = COMPONENT_CATALOG.map((c) => `${c.id}(${c.category})`).join(', ');
  const sys = `You are DoomBot's Robotics Engineering AI. Design custom modular robots and Blockly combat/navigation strategies.
Available catalog IDs: ${catalogIds}.
Reply ONLY with valid JSON:
{
  "reply": "concise 2-3 sentence engineering advice explaining why this build & code work",
  "tips": ["tip 1", "tip 2"],
  "chassis": "body_basic|body_heavy|body_lightweight|body_racing|body_spider|body_stealth|body_juggernaut",
  "movementId": "valid movement id",
  "weaponId": "valid weapon id or empty string for navigation",
  "sensorId": "valid sensor id",
  "extraIds": ["valid additional id"],
  "tactic": {
    "movement": "chase|orbit_left|orbit_right|hold_center|retreat|patrol",
    "speed": 30-100,
    "strikeRangePx": 80-480,
    "useAbility": true,
    "hpBelowPct": 45,
    "avoidWalls": true
  }
}`;
  const userMsg = robot
    ? `Current robot: ${safeRobotName} (chassis=${robot.chassisType}, speed=${robot.stats.speed}, durability=${robot.stats.durability}, sensorRange=${robot.stats.sensorRange}, mounted=${robot.components.map((c) => sanitizeText(c.componentId, 40)).join(', ') || 'none'}). User prompt: ${safePrompt}`
    : safePrompt;

  // 1. Primary live AI via Google Gemini (structured JSON -> real custom hardware + custom AST)
  const geminiJsonRaw = await callGeminiApi(sys, userMsg, 520, true);
  if (geminiJsonRaw) {
    try {
      const cleaned = geminiJsonRaw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {
        reply?: string;
        tips?: string[];
        chassis?: string;
        movementId?: string;
        weaponId?: string;
        sensorId?: string;
        extraIds?: string[];
        tactic?: {
          movement?: 'chase' | 'orbit_left' | 'orbit_right' | 'hold_center' | 'retreat' | 'patrol';
          speed?: number;
          strikeRangePx?: number;
          useAbility?: boolean;
          hpBelowPct?: number;
          avoidWalls?: boolean;
        };
      };
      if (parsed.reply) {
        const blueprint = buildCustomRobotBlueprint({
          chassis: parsed.chassis,
          movementId: parsed.movementId,
          weaponId: parsed.weaponId,
          sensorId: parsed.sensorId,
          extraIds: parsed.extraIds,
          tactic: parsed.tactic,
        });
        return {
          reply: parsed.reply,
          source: 'ai',
          suggestedChassis: blueprint.chassis,
          suggestedComponents: blueprint.components,
          suggestedProgram: blueprint.program,
          tips: Array.isArray(parsed.tips) && parsed.tips.length > 0
            ? parsed.tips.slice(0, 3)
            : ['Powered by Gemini — click Apply to install this custom chassis, parts & Blockly logic.'],
        };
      }
    } catch {
      // Fallback cleanly below
    }
  }

  const choosePreset = () =>
    lower.includes('battle') || lower.includes('sumo') || lower.includes('fight') || lower.includes('weapon')
      ? buildBattlePreset()
      : lower.includes('speed') || lower.includes('fast')
        ? buildSpeedPreset()
        : buildMazePreset();

  // 2. Optional secondary OpenAI fallback if valid sk- key is configured
  if (env.OPENAI_API_KEY && env.OPENAI_API_KEY.startsWith('sk-')) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: userMsg },
          ],
          max_tokens: 350,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) {
        const json: any = await resp.json();
        const text = json?.choices?.[0]?.message?.content;
        if (text) {
          const preset = choosePreset();
          return {
            reply: text,
            source: 'ai',
            suggestedChassis: preset.chassis,
            suggestedComponents: preset.components,
            suggestedProgram: preset.program,
            tips: ['Apply the recommended hardware or Blockly template below with one click.'],
          };
        }
      }
    } catch {
      // Fall through cleanly to deterministic engine
    }
  }

  // Deterministic engineering diagnostic & synthesis fallback
  if (lower.includes('diagnos') || lower.includes('fix') || lower.includes('why') || lower.includes('fail')) {
    const tips: string[] = [];
    if (robot) {
      const hasMovement = robot.components.some((c) => COMPONENT_CATALOG.find((d) => d.id === c.componentId)?.category === 'movement');
      const hasSensor = robot.components.some((c) => COMPONENT_CATALOG.find((d) => d.id === c.componentId)?.category === 'sensor');
      if (!hasMovement) tips.push('Critical: Attach Left and Right drive wheels or tracks in the Workshop; without movement parts speed is capped at 20%.');
      if (!hasSensor) tips.push('Warning: No distance sensor detected. Mount an HC-SR04 Ultrasonic Array on the front slot so "Obstacle Detected" triggers accurately.');
      if (robot.stats.batteryCapacity < 150) tips.push('Mount a LiPo 6S Power Pack on the rear bay for longer endurance runs.');
      if (!robot.program?.compiled?.onStart?.length) tips.push('Program is empty: add a "When Simulation Starts" -> "Repeat Forever" loop in Programming Studio.');
      if (tips.length === 0) {
        const stats = calculateRobotStats(robot.chassisType, robot.components);
        tips.push(`Hardware looks balanced (Score ${stats.performanceScore}). Try lowering turn wait times to 0.25s-0.35s for tighter obstacle clearance.`);
      }
    } else {
      tips.push('Select or create a robot first, ensure both Left/Right Drive slots are populated, and mount a front Ultrasonic sensor.');
    }

    return {
      reply: `Diagnostics complete${robot ? ` for "${robot.name}"` : ''}. Here are the key hardware and logic findings:`,
      source: 'engineering-engine',
      tips,
    };
  }

  if (lower.includes('battle') || lower.includes('sumo') || lower.includes('combat') || lower.includes('fight')) {
    const preset = buildBattlePreset();
    return {
      reply: 'For Battle Arena and Robot Sumo, prioritize mass, traction, and impact armor. I recommend the Titan Heavy Chassis paired with Armored Tank Treads, a Composite Ram Shield, and a Tactile Impact Bumper programmed to surge forward on contact.',
      source: 'engineering-engine',
      suggestedChassis: preset.chassis,
      suggestedComponents: preset.components,
      suggestedProgram: preset.program,
      tips: [
        'Tank Treads provide +28 Stability per side to resist ring-out pushes.',
        'Use "Touch Activated" inside a Forever loop to detect enemy hull contact immediately.',
      ],
    };
  }

  if (lower.includes('speed') || lower.includes('fast') || lower.includes('race')) {
    const preset = buildSpeedPreset();
    return {
      reply: 'For maximum velocity on the Speed Challenge, strip excess armor and deploy the Apex Aero Chassis with dual Brushless Servo Drives and a rear Gyroscopic Stabilizer.',
      source: 'engineering-engine',
      suggestedChassis: preset.chassis,
      suggestedComponents: preset.components,
      suggestedProgram: preset.program,
      tips: [
        'Keep total weight under 25kg to prevent acceleration drag.',
        'Use Set Motor Speed = 100 at simulation start.',
      ],
    };
  }

  // Default: Maze / Obstacle Navigation
  const preset = buildMazePreset();
  return {
    reply: 'To navigate a maze or obstacle field reliably, use the Mk-I Standard Chassis with All-Terrain Wheels, a front HC-SR04 Ultrasonic Array (+175px range), and a LiPo 6S Power Pack. Program a Forever loop checking "Distance to Obstacle < 85" to pivot 90 degrees cleanly before impact.',
    source: 'engineering-engine',
    suggestedChassis: preset.chassis,
    suggestedComponents: preset.components,
    suggestedProgram: preset.program,
    tips: [
      'Mount Ultrasonic sensors on the Front Mount slot for forward raycasting.',
      'Pair Turn Right (90°) with a short 0.3s Wait so the robot clears walls without spinning in place.',
    ],
  };
}

export async function analyzeStudioProgram(
  code: string,
  warnings: string[],
  robot?: RobotDesign | null
): Promise<{
  explanation: string;
  tips: string[];
  improvedPrompt?: string;
  improvedSummary?: string;
  source: 'gemini' | 'engineering-engine';
}> {
  const safeCode = sanitizeText(code, 4000, true);
  const safeWarnings = (Array.isArray(warnings) ? warnings : [])
    .slice(0, 20)
    .map((w) => sanitizeText(w, 250))
    .filter(Boolean);
  const safeRobotName = robot ? sanitizeText(robot.name, 60) : '';
  const weapon = robot ? resolveRobotWeapon(robot.chassisType, robot.components) : null;
  const ability = robot ? resolveRobotAbility(robot.chassisType, robot.components) : null;
  const sys = `You are a DoomBot Blockly mentor. Explain the user's compiled robot code clearly and suggest 1 tactical optimization matching their equipped hardware.
Reply ONLY with valid JSON:
{
  "explanation": "2 clear sentences explaining what this code currently makes the robot do",
  "tips": ["specific fix or range tip 1", "specific tip 2"],
  "improvedSummary": "short 3-5 word optimized tactic label",
  "movement": "chase|orbit_left|orbit_right|hold_center|retreat|patrol",
  "speed": 30-100,
  "strikeRangePx": 80-480,
  "hpBelowPct": 45
}`;
  const userMsg = `Robot: ${robot ? `${safeRobotName}, weapon=${weapon?.label} (${weapon?.rangePx}px range), ability=${ability?.label}, speed=${robot.stats.speed}` : 'default bot'}.
Warnings: ${safeWarnings.join(' | ') || 'none'}.
Code:\n${safeCode.slice(0, 1400)}`;

  const raw = await callGeminiApi(sys, userMsg, 360, true);
  if (raw) {
    try {
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {
        explanation?: string;
        tips?: string[];
        improvedSummary?: string;
        movement?: string;
        speed?: number;
        strikeRangePx?: number;
        hpBelowPct?: number;
      };
      if (parsed.explanation) {
        const range = Math.max(75, Math.min(480, Number(parsed.strikeRangePx) || (weapon ? Math.min(450, Math.round(weapon.rangePx * 0.9)) : 165)));
        const movePart =
          parsed.movement === 'orbit_left'
            ? 'circle strafe left'
            : parsed.movement === 'orbit_right'
              ? 'circle strafe right'
              : parsed.movement === 'hold_center'
                ? 'hold center sumo'
                : parsed.movement === 'retreat'
                  ? 'retreat kiter'
                  : `chase enemy speed ${Math.max(40, Math.min(100, Number(parsed.speed) || 92))}`;
        return {
          explanation: parsed.explanation,
          tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 3) : [],
          improvedPrompt: `${movePart}, fire within ${range}px, use ability hp below ${Math.max(20, Math.min(80, Number(parsed.hpBelowPct) || 45))}`,
          improvedSummary: parsed.improvedSummary || 'Gemini Optimized Tactic',
          source: 'gemini',
        };
      }
    } catch {
      // fallback cleanly
    }
  }

  const optimalRange = weapon ? Math.min(450, Math.round(weapon.rangePx * 0.9)) : 160;
  const isRanged = Boolean(weapon && weapon.rangePx >= 240);
  return {
    explanation:
      warnings.length > 0
        ? `Your code has ${warnings.length} compiler warning(s) that may stop it from running continuously in combat.`
        : `Your code runs inside an event loop using ${weapon?.label || 'your equipped weapon'} (${weapon?.rangePx || 100}px range).`,
    tips: [
      ...warnings,
      `Set "enemy within __ px" near ${optimalRange}px to match ${weapon?.label || 'your weapon'}.`,
    ].slice(0, 3),
    improvedPrompt: isRanged
      ? `circle strafe right, fire within ${optimalRange}px, use ability hp below 50`
      : `chase enemy speed 94, fire within ${optimalRange}px, use ability hp below 45`,
    improvedSummary: isRanged ? 'Optimized Ranged Strafer' : 'Optimized Close Brawler',
    source: 'engineering-engine',
  };
}

export async function analyzeBattleOutcome(input: {
  winner: 'player' | 'opponent' | 'draw';
  mode: string;
  environment?: string;
  playerScore: number;
  opponentScore: number;
  opponentName: string;
  telemetry?: {
    damageDealt?: number;
    damageTaken?: number;
    collisions?: number;
    abilitiesUsed?: number;
    peakSpeed?: number;
    energyEfficiency?: number;
  };
  robot?: RobotDesign | null;
}): Promise<{
  headline: string;
  analysis: string;
  upgrades: string[];
  source: 'gemini' | 'engineering-engine';
}> {
  const safeMode = sanitizeText(input.mode, 40) || 'last_standing';
  const safeEnvironment = sanitizeText(input.environment || 'battlebox', 40) || 'battlebox';
  const safeOpponentName = sanitizeText(input.opponentName, 80) || 'Rival';
  const safePlayerScore = clampFinite(input.playerScore, 0, 100000, 0);
  const safeOpponentScore = clampFinite(input.opponentScore, 0, 100000, 0);
  const safeTelemetry = {
    damageDealt: clampFinite(input.telemetry?.damageDealt, 0, 100000, 0),
    damageTaken: clampFinite(input.telemetry?.damageTaken, 0, 100000, 0),
    collisions: clampFinite(input.telemetry?.collisions, 0, 10000, 0),
    abilitiesUsed: clampFinite(input.telemetry?.abilitiesUsed, 0, 10000, 0),
    peakSpeed: clampFinite(input.telemetry?.peakSpeed, 0, 10000, 0),
    energyEfficiency: clampFinite(input.telemetry?.energyEfficiency, 0, 100, 80),
  };
  const safeRobotName = input.robot ? sanitizeText(input.robot.name, 60) : '';
  const weapon = input.robot ? resolveRobotWeapon(input.robot.chassisType, input.robot.components) : null;
  const ability = input.robot ? resolveRobotAbility(input.robot.chassisType, input.robot.components) : null;
  const sys = `You are DoomBot's Combat Analyst. Diagnose a 1v1 robot battle result and suggest 3 crisp hardware or Blockly improvements.
Reply ONLY with valid JSON: {"headline":"short 4-7 word match verdict","analysis":"2 clear tactical sentences citing their actual numbers","upgrades":["upgrade 1","upgrade 2","upgrade 3"]}.`;
  const userMsg = `Outcome: ${input.winner}, Mode: ${safeMode}, Arena: ${safeEnvironment}, Score: ${safePlayerScore} vs ${safeOpponentScore} vs ${safeOpponentName}.
Robot: ${input.robot ? `${safeRobotName} (${input.robot.chassisType}, weapon=${weapon?.label}, ability=${ability?.label})` : 'standard'}.
Telemetry: ${JSON.stringify(safeTelemetry)}.`;

  const raw = await callGeminiApi(sys, userMsg, 320, true);
  if (raw) {
    try {
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as { headline?: string; analysis?: string; upgrades?: string[] };
      if (parsed.analysis) {
        return {
          headline: parsed.headline || 'Gemini Post-Match Tactical Report',
          analysis: parsed.analysis,
          upgrades: Array.isArray(parsed.upgrades) ? parsed.upgrades.slice(0, 3) : [],
          source: 'gemini',
        };
      }
    } catch {
      // fallback cleanly
    }
  }

  const dealt = input.telemetry?.damageDealt ?? 0;
  const taken = input.telemetry?.damageTaken ?? 0;
  const eff = input.telemetry?.energyEfficiency ?? 80;
  return {
    headline: input.winner === 'player' ? 'Victory Secured — Telemetry Review' : 'Combat Review — Adjustment Needed',
    analysis: `You dealt ${dealt} damage while taking ${taken} damage in ${input.mode.replace(/_/g, ' ')} (${input.environment || 'battlebox'}), finishing with ${eff}% energy efficiency.`,
    upgrades: [
      dealt < taken ? 'Mount Composite Armor Plating or time Kinetic Brace before high-speed rams.' : 'Pressure rivals consistently inside optimal weapon range.',
      eff < 45 ? 'Reduce continuous boost duration or equip a LiPo 6S Power Pack to avoid brownouts.' : 'Energy reserves stayed healthy — increase pursuit throttle cleanly.',
      (input.telemetry?.abilitiesUsed ?? 0) === 0 ? 'Bind Spacebar [Ability] or trigger "activate tactical ability" in Studio when HP dips.' : 'Good ability timing — refine strafe angle around arena hazards.',
    ],
    source: 'engineering-engine',
  };
}
