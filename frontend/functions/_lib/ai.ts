import {
  buildCustomRobotBlueprint,
  CompiledRobotProgram,
  COMPONENT_CATALOG,
  PlacedComponent,
  resolveRobotAbility,
  resolveRobotWeapon,
  RobotDesign,
  synthesizeLocalRobotBuild,
} from '@doombot/shared';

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

const DEFAULT_GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];
const GEMINI_TIMEOUT_MS = 12_000;
const AI_CACHE_TTL_MS = 2 * 60 * 1000;
const AI_CACHE_MAX_ENTRIES = 50;

const aiResponseCache = new Map<string, { value: string; expiresAt: number }>();

function sanitizePromptText(input: string, maxLen: number): string {
  // Remove non-printable control characters except tab and newline, then clamp length.
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function resolveGeminiModels(geminiModels?: string): string[] {
  const parsed = (geminiModels || '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => /^[a-zA-Z0-9._-]+$/.test(m));
  return parsed.length > 0 ? parsed : DEFAULT_GEMINI_MODELS;
}

function getCachedAiResponse(key: string): string | null {
  const entry = aiResponseCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    aiResponseCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedAiResponse(key: string, value: string): void {
  const now = Date.now();
  if (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    for (const [k, entry] of aiResponseCache.entries()) {
      if (now >= entry.expiresAt) aiResponseCache.delete(k);
    }
    while (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
      const oldestKey = aiResponseCache.keys().next().value;
      if (oldestKey === undefined) break;
      aiResponseCache.delete(oldestKey);
    }
  }
  aiResponseCache.set(key, { value, expiresAt: now + AI_CACHE_TTL_MS });
}

function logAiError(model: string, reason: string, extra?: Record<string, unknown>): void {
  console.error(
    JSON.stringify({
      level: 'error',
      scope: 'pages-ai',
      timestamp: new Date().toISOString(),
      model,
      reason,
      ...extra,
    })
  );
}

async function callPagesGemini(
  systemPrompt: string,
  userPrompt: string,
  geminiApiKey?: string,
  maxOutputTokens = 420,
  jsonMode = false,
  geminiModels?: string
): Promise<string | null> {
  const key = geminiApiKey?.trim();
  if (!key) return null;

  const cleanSystem = sanitizePromptText(systemPrompt, 4000);
  const cleanUser = sanitizePromptText(userPrompt, 3000);
  const models = resolveGeminiModels(geminiModels);
  const cacheKey = `${models.join(',')}|${maxOutputTokens}|${jsonMode ? 1 : 0}|${cleanSystem.slice(0, 120)}|${cleanUser}`;
  const cached = getCachedAiResponse(cacheKey);
  if (cached) return cached;

  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: cleanSystem }] },
          contents: [{ role: 'user', parts: [{ text: cleanUser }] }],
          generationConfig: {
            maxOutputTokens,
            temperature: jsonMode ? 0.2 : 0.65,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });
      if (!res.ok) {
        logAiError(model, 'http_error', { status: res.status });
        continue;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const parts = json.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        const text = parts.map((p) => p?.text || '').join('').trim();
        if (text) {
          setCachedAiResponse(cacheKey, text);
          return text;
        }
      }
      logAiError(model, 'empty_response');
    } catch (err) {
      logAiError(model, 'fetch_exception', {
        name: err instanceof Error ? err.name : undefined,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return null;
}

export async function generateAssistantAdvice(
  prompt: string,
  robot: RobotDesign | null,
  geminiApiKey?: string,
  geminiModels?: string
) {
  const cleanPrompt = sanitizePromptText(prompt, 1000);
  const smartFallback = synthesizeLocalRobotBuild(cleanPrompt);
  const base = {
    reply: smartFallback.reply,
    source: 'engineering-engine' as const,
    suggestedName: smartFallback.suggestedName,
    suggestedChassis: smartFallback.chassis,
    suggestedComponents: smartFallback.components,
    suggestedProgram: smartFallback.program,
    tips: smartFallback.tips,
  };
  const chassisList = COMPONENT_CATALOG.filter((c) => c.category === 'body').map((c) => c.id).join('|');
  const catalogIds = COMPONENT_CATALOG.map((c) => `${c.id}(${c.category})`).join(', ');
  const sys = `You are DoomBot's Robotics Engineering AI. Design modular robots and Blockly tactics.
Catalog: ${catalogIds}.
Reply ONLY with valid JSON:
{
  "reply": "concise 2-3 sentence engineering answer",
  "tips": ["tip 1", "tip 2"],
  "chassis": "${chassisList}",
  "movementId": "valid movement id",
  "weaponId": "valid weapon id or empty string",
  "secondaryWeaponId": "optional second weapon id or empty string",
  "sensorId": "valid sensor id",
  "extraIds": ["up to 3 valid additional ids"],
  "tactic": {"movement":"chase|orbit_left|orbit_right|hold_center|retreat|patrol","speed":90,"strikeRangePx":180,"useAbility":true,"hpBelowPct":45,"avoidWalls":true}
}`;
  const contextSummary = robot
    ? `Robot "${sanitizePromptText(robot.name, 60)}" (${robot.chassisType}, stats=${JSON.stringify(robot.stats)})`
    : 'No active robot selected.';

  const raw = await callPagesGemini(sys, `${contextSummary}. Prompt: ${cleanPrompt}`, geminiApiKey, 500, true, geminiModels);
  if (raw) {
    try {
      const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()) as {
        reply?: string;
        tips?: string[];
        chassis?: string;
        movementId?: string;
        weaponId?: string;
        secondaryWeaponId?: string;
        sensorId?: string;
        extraIds?: string[];
        tactic?: Record<string, unknown>;
      };
      if (parsed.reply) {
        const bp = buildCustomRobotBlueprint({
          chassis: parsed.chassis,
          movementId: parsed.movementId,
          weaponId: parsed.weaponId,
          secondaryWeaponId: parsed.secondaryWeaponId,
          sensorId: parsed.sensorId,
          extraIds: parsed.extraIds,
          tactic: parsed.tactic as any,
        });
        return {
          reply: parsed.reply,
          source: 'ai' as const,
          suggestedChassis: bp.chassis,
          suggestedComponents: bp.components,
          suggestedProgram: bp.program,
          tips: Array.isArray(parsed.tips) && parsed.tips.length > 0 ? parsed.tips.slice(0, 3) : base.tips,
        };
      }
    } catch {
      // fall back cleanly
    }
  }
  return base;
}

export async function synthesizeStudioStrategy(
  prompt: string,
  robot: RobotDesign | null,
  geminiApiKey?: string,
  geminiModels?: string
) {
  const cleanPrompt = sanitizePromptText(prompt, 600);
  const weapon = robot ? resolveRobotWeapon(robot.chassisType, robot.components) : null;
  const sys = `Convert user robot tactics into ONE JSON directive.
Reply ONLY with JSON: {"movement":"chase|orbit_left|orbit_right|hold_center|retreat|patrol","speed":30-100,"strikeRangePx":75-550,"useAbility":true|false,"hpBelowPct":15-85,"summary":"short 3-6 word tactic title"}.
Robot: ${robot ? `${sanitizePromptText(robot.name, 60)}, weapon=${weapon?.label} (${weapon?.rangePx}px)` : 'standard bot'}.`;

  const raw = await callPagesGemini(sys, cleanPrompt, geminiApiKey, 200, true, geminiModels);
  if (raw) {
    try {
      const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()) as {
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

      const range = Math.max(70, Math.min(550, Number(parsed.strikeRangePx) || 180));
      parts.push(`fire within ${range}px`);
      if (parsed.useAbility !== false) {
        parts.push(`use ability hp below ${Math.max(15, Math.min(85, Number(parsed.hpBelowPct) || 50))}`);
      }
      return {
        normalizedPrompt: parts.join(', '),
        summary: parsed.summary || 'Gemini AI Tactic',
        source: 'gemini' as const,
      };
    } catch {
      // fallback cleanly
    }
  }
  return {
    normalizedPrompt: cleanPrompt,
    summary: 'Compiled from prompt',
    source: 'engineering-engine' as const,
  };
}

export async function analyzeStudioProgram(
  code: string,
  warnings: string[],
  robot: RobotDesign | null,
  geminiApiKey?: string,
  geminiModels?: string
) {
  const cleanCode = sanitizePromptText(code, 1400);
  const cleanWarnings = warnings.slice(0, 12).map((w) => sanitizePromptText(w, 200)).filter(Boolean);
  const weapon = robot ? resolveRobotWeapon(robot.chassisType, robot.components) : null;
  const ability = robot ? resolveRobotAbility(robot.chassisType, robot.components) : null;
  const sys = `You are a DoomBot Blockly mentor. Reply ONLY with valid JSON:
{"explanation":"2 sentences explaining what the code does","tips":["tip 1","tip 2"],"improvedSummary":"short label","movement":"chase|orbit_left|orbit_right|hold_center|retreat","speed":92,"strikeRangePx":180,"hpBelowPct":45}`;
  const raw = await callPagesGemini(
    sys,
    `Weapon=${weapon?.label} (${weapon?.rangePx}px), Ability=${ability?.label}, Warnings=${cleanWarnings.join(' | ') || 'none'}\nCode:\n${cleanCode}`,
    geminiApiKey,
    360,
    true,
    geminiModels
  );
  if (raw) {
    try {
      const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()) as {
        explanation?: string;
        tips?: string[];
        improvedSummary?: string;
        movement?: string;
        speed?: number;
        strikeRangePx?: number;
        hpBelowPct?: number;
      };
      if (parsed.explanation) {
        const range = Math.max(75, Math.min(480, Number(parsed.strikeRangePx) || 180));
        const mv =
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
          improvedPrompt: `${mv}, fire within ${range}px, use ability hp below ${Math.max(20, Math.min(80, Number(parsed.hpBelowPct) || 45))}`,
          improvedSummary: parsed.improvedSummary || 'Gemini Optimized Tactic',
          source: 'gemini' as const,
        };
      }
    } catch {
      // fallback cleanly
    }
  }
  const optRange = weapon ? Math.min(450, Math.round(weapon.rangePx * 0.9)) : 160;
  return {
    explanation: `Runs inside your robot loop using ${weapon?.label || 'your weapon'} (${weapon?.rangePx || 100}px range).`,
    tips: [...warnings, `Match "enemy within __ px" to ~${optRange}px for reliable hits.`].slice(0, 3),
    improvedPrompt: `chase enemy speed 94, fire within ${optRange}px, use ability hp below 45`,
    improvedSummary: 'Optimized Tactic',
    source: 'engineering-engine' as const,
  };
}

export async function analyzeBattleOutcome(
  input: {
    winner: string;
    mode: string;
    environment?: string;
    playerScore: number;
    opponentScore: number;
    opponentName: string;
    telemetry?: Record<string, number>;
    robot: RobotDesign | null;
  },
  geminiApiKey?: string,
  geminiModels?: string
) {
  const cleanMode = sanitizePromptText(input.mode, 64);
  const cleanEnv = sanitizePromptText(input.environment || 'battlebox', 64);
  const cleanOpponent = sanitizePromptText(input.opponentName, 80);
  const weapon = input.robot ? resolveRobotWeapon(input.robot.chassisType, input.robot.components) : null;
  const sys = `You are DoomBot's Combat Analyst. Reply ONLY with JSON: {"headline":"short verdict","analysis":"2 clear tactical sentences","upgrades":["upgrade 1","upgrade 2","upgrade 3"]}.`;
  const raw = await callPagesGemini(
    sys,
    `Outcome=${input.winner}, Mode=${cleanMode}, Arena=${cleanEnv}, Score=${input.playerScore}-${input.opponentScore} vs ${cleanOpponent}, Weapon=${weapon?.label}, Telemetry=${JSON.stringify(input.telemetry || {}).slice(0, 800)}`,
    geminiApiKey,
    320,
    true,
    geminiModels
  );
  if (raw) {
    try {
      const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()) as {
        headline?: string;
        analysis?: string;
        upgrades?: string[];
      };
      if (parsed.analysis) {
        return {
          headline: parsed.headline || 'Gemini Post-Match Report',
          analysis: parsed.analysis,
          upgrades: Array.isArray(parsed.upgrades) ? parsed.upgrades.slice(0, 3) : [],
          source: 'gemini' as const,
        };
      }
    } catch {
      // fallback cleanly
    }
  }
  const dealt = input.telemetry?.damageDealt ?? 0;
  const taken = input.telemetry?.damageTaken ?? 0;
  return {
    headline: input.winner === 'player' ? 'Victory Telemetry Summary' : 'Combat Adjustment Summary',
    analysis: `Dealt ${dealt} damage and received ${taken} damage in ${input.mode.replace(/_/g, ' ')} (${input.environment || 'battlebox'}).`,
    upgrades: [
      dealt < taken ? 'Add Composite Armor or time Kinetic Brace ahead of collisions.' : 'Maintain optimal weapon range pressure.',
      'Check "enemy within __ px" in Studio to match your weapon range.',
      'Use arena hazards or strafe angles to punish slower rivals.',
    ],
    source: 'engineering-engine' as const,
  };
}
