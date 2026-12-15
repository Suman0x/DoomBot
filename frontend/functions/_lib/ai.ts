import { CompiledRobotProgram, PlacedComponent, RobotDesign } from '@doombot/shared';

function buildDefaultStrategy(prompt: string): {
  reply: string;
  source: 'engineering-engine';
  suggestedChassis: string;
  suggestedComponents: PlacedComponent[];
  suggestedProgram: { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram };
  tips: string[];
} {
  const lower = prompt.toLowerCase();
  const isCombat = /sumo|battle|fight|push|attack|combat|arena/.test(lower);

  const suggestedChassis = isCombat ? 'body_heavy' : 'body_racing';
  const suggestedComponents: PlacedComponent[] = isCombat
    ? [
        { instanceId: 'ai_wl', componentId: 'move_tank_tracks', slotId: 'slot_wl', x: -64, y: 4, rotation: 0 },
        { instanceId: 'ai_wr', componentId: 'move_tank_tracks', slotId: 'slot_wr', x: 64, y: 4, rotation: 0 },
        { instanceId: 'ai_arm', componentId: 'add_armor_plate', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
        { instanceId: 'ai_ir', componentId: 'sensor_infrared', slotId: 'slot_top', x: 0, y: -10, rotation: 0 },
      ]
    : [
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
            condition: { kind: 'OBSTACLE_DETECTED' },
            thenBranch: [
              { id: 'ai_tr', type: 'TURN_RIGHT', angle: isCombat ? 45 : 90 },
              { id: 'ai_wt', type: 'WAIT', seconds: 0.25 },
            ],
            elseBranch: [{ id: 'ai_fw', type: 'MOVE_FORWARD', speed: isCombat ? 92 : 76 }],
          },
        ],
      },
    ],
    onObstacle: [{ id: 'ai_obs_t', type: 'TURN_RIGHT', angle: 75 }],
    onLowBattery: [{ id: 'ai_low', type: 'SET_MOTOR_SPEED', speed: 50 }],
    variables: [],
    blockCount: 6,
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
                      COND: { block: { type: 'doombot_obstacle_detected', id: 'ai_blk_obs' } },
                      THEN: {
                        block: {
                          type: 'doombot_turn_right',
                          id: 'ai_blk_turn',
                          fields: { ANGLE: isCombat ? 45 : 90 },
                          next: { block: { type: 'doombot_wait', id: 'ai_blk_wait', fields: { SECONDS: 0.25 } } },
                        },
                      },
                      ELSE: {
                        block: { type: 'doombot_move_forward', id: 'ai_blk_fwd', fields: { SPEED: isCombat ? 92 : 76 } },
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

  return {
    reply: isCombat
      ? 'Recommended heavy tank-track loadout with front armor and high-throttle pursuit.'
      : 'Recommended balanced wheel drive with front ultrasonic obstacle avoidance.',
    source: 'engineering-engine',
    suggestedChassis,
    suggestedComponents,
    suggestedProgram: { workspaceJson, compiled },
    tips: [
      'Keep center-of-mass balanced between left and right drive wheels.',
      'Pair Ultrasonic or Infrared sensors with short turn intervals to avoid oscillation.',
    ],
  };
}

export async function generateAssistantAdvice(
  prompt: string,
  robot: RobotDesign | null,
  geminiApiKey?: string
) {
  const base = buildDefaultStrategy(prompt);
  if (!geminiApiKey?.trim()) return base;

  try {
    const contextSummary = robot
      ? `Robot "${robot.name}" (${robot.chassisType}), stats=${JSON.stringify(robot.stats)}`
      : 'No active robot selected.';
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiApiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are DoomBot AI Robotics Coach. Give a concise 2-3 sentence engineering answer for: "${prompt}". Context: ${contextSummary}`,
                },
              ],
            },
          ],
        }),
      }
    );
    if (res.ok) {
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) {
        return { ...base, reply: text, source: 'ai' as const };
      }
    }
  } catch {
    // fall back to deterministic engineering response
  }
  return base;
}

export async function synthesizeStudioStrategy(
  prompt: string,
  robot: RobotDesign | null,
  geminiApiKey?: string
) {
  const advice = await generateAssistantAdvice(prompt, robot, geminiApiKey);
  return {
    summary: advice.reply,
    source: advice.source,
    program: advice.suggestedProgram,
    tips: advice.tips,
  };
}
