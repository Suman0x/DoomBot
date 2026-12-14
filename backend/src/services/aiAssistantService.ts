import {
  calculateRobotStats,
  CompiledRobotProgram,
  COMPONENT_CATALOG,
  PlacedComponent,
  RobotDesign,
} from '@doombot/shared';
import { env } from '../config/env';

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

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];

async function callGeminiApi(
  systemPrompt: string,
  userPrompt: string,
  maxOutputTokens = 400,
  jsonMode = false
): Promise<string | null> {
  if (!env.GEMINI_API_KEY) return null;
  for (const model of GEMINI_MODELS) {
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
        if (text) return text;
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
  const sys = `You convert user robot combat tactics into ONE concise canonical directive line for DoomBot's Blockly compiler.
Reply ONLY with valid JSON: {"movement":"chase|orbit_left|orbit_right|hold_center|retreat|patrol","speed":30-100,"strikeRangePx":80-450,"useAbility":true|false,"hpBelowPct":15-85,"summary":"short 3-6 word tactic title"}.
Robot context: ${robot ? `${robot.name}, chassis=${robot.chassisType}, speed=${robot.stats.speed}, sensorRange=${robot.stats.sensorRange}` : 'standard bot'}.`;

  const raw = await callGeminiApi(sys, prompt, 180, true);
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

      const range = Math.max(70, Math.min(450, Number(parsed.strikeRangePx) || 180));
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
  const lower = prompt.toLowerCase();
  const sys = `You are DoomBot's Robotics Engineering Assistant. Keep replies concise, practical, and focused on modular robot hardware (${COMPONENT_CATALOG.map((c) => c.id).join(', ')}) and Blockly visual blocks (Move Forward/Backward, Turn Left/Right, Chase Enemy, Circle-Strafe, Hold Center, Fire Primary Weapon, Activate Ability, Distance to Obstacle, Enemy Within, Touch Activated, Battery Level, If/Else, Forever).`;
  const userMsg = robot
    ? `Current robot: ${robot.name} (chassis ${robot.chassisType}, speed ${robot.stats.speed}, durability ${robot.stats.durability}, sensorRange ${robot.stats.sensorRange}, mounted=${robot.components.map((c) => c.componentId).join(', ') || 'none'}). User asks: ${prompt}`
    : prompt;

  const choosePreset = () =>
    lower.includes('battle') || lower.includes('sumo') || lower.includes('fight') || lower.includes('weapon')
      ? buildBattlePreset()
      : lower.includes('speed') || lower.includes('fast')
        ? buildSpeedPreset()
        : buildMazePreset();

  // 1. Primary live AI via Google Gemini
  const geminiText = await callGeminiApi(sys, userMsg, 420, false);
  if (geminiText) {
    const preset = choosePreset();
    return {
      reply: geminiText,
      source: 'ai',
      suggestedChassis: preset.chassis,
      suggestedComponents: preset.components,
      suggestedProgram: preset.program,
      tips: ['Powered by Gemini 2.5 Flash — click Apply above to deploy hardware or Blockly logic.'],
    };
  }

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
