import { CHASSIS_ATTACHMENT_POINTS, COMPONENT_CATALOG } from '../constants/components';
import { CompiledRobotProgram, PlacedComponent, RobotInstruction } from '../types';

export interface TacticDirectiveSpec {
  movement?: 'chase' | 'orbit_left' | 'orbit_right' | 'hold_center' | 'retreat' | 'patrol';
  speed?: number;
  strikeRangePx?: number;
  useAbility?: boolean;
  hpBelowPct?: number;
  avoidWalls?: boolean;
}

export interface CustomRobotBlueprintInput {
  chassis?: string;
  movementId?: string;
  weaponId?: string;
  sensorId?: string;
  extraIds?: string[];
  tactic?: TacticDirectiveSpec;
}

interface WorkspaceBlockNode {
  type: string;
  id: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block: WorkspaceBlockNode }>;
  next?: { block: WorkspaceBlockNode };
}

function createIdGenerator(seedPrefix = 'ai'): (p?: string) => string {
  let counter = 0;
  return (p = seedPrefix) => `${p}_${++counter}`;
}

function countAstNodes(instructions: RobotInstruction[]): number {
  let total = 0;
  for (const inst of instructions) {
    total += 1;
    if (inst.type === 'IF') {
      total += countAstNodes(inst.thenBranch);
      if (inst.elseBranch) total += countAstNodes(inst.elseBranch);
    } else if (inst.type === 'REPEAT' || inst.type === 'FOREVER') {
      total += countAstNodes(inst.body);
    }
  }
  return total;
}

function chainNodes(nodes: WorkspaceBlockNode[]): WorkspaceBlockNode | undefined {
  if (nodes.length === 0) return undefined;
  for (let i = 0; i < nodes.length - 1; i++) {
    nodes[i].next = { block: nodes[i + 1] };
  }
  return nodes[0];
}

function resolveCatalogItem(id: string | undefined, expectedCategory: string): string | undefined {
  if (!id) return undefined;
  const hit = COMPONENT_CATALOG.find((c) => c.id === id && c.category === expectedCategory);
  return hit?.id;
}

/**
 * Builds valid chassis-aligned PlacedComponents and matching Blockly workspace JSON + compiled AST.
 */
export function buildCustomRobotBlueprint(input: CustomRobotBlueprintInput): {
  chassis: string;
  components: PlacedComponent[];
  program: { workspaceJson: Record<string, unknown>; compiled: CompiledRobotProgram };
} {
  const nid = createIdGenerator('ai');
  const validChassis = CHASSIS_ATTACHMENT_POINTS[input.chassis || ''] ? input.chassis! : 'body_basic';
  const slots = CHASSIS_ATTACHMENT_POINTS[validChassis] || CHASSIS_ATTACHMENT_POINTS.body_basic;

  const moveId = resolveCatalogItem(input.movementId, 'movement') || 'move_standard_wheel';
  const weaponId = resolveCatalogItem(input.weaponId, 'weapon');
  const sensorId = resolveCatalogItem(input.sensorId, 'sensor') || 'sensor_ultrasonic';

  const components: PlacedComponent[] = [];
  const slotLeft = slots.find((s) => s.slotType === 'wheel_left');
  const slotRight = slots.find((s) => s.slotType === 'wheel_right');
  const slotFront = slots.find((s) => s.slotType === 'front');
  const slotTop = slots.find((s) => s.slotType === 'top');
  const slotRear = slots.find((s) => s.slotType === 'rear');

  if (slotLeft) components.push({ instanceId: nid('wl'), componentId: moveId, slotId: slotLeft.id, x: slotLeft.x, y: slotLeft.y, rotation: 0 });
  if (slotRight) components.push({ instanceId: nid('wr'), componentId: moveId, slotId: slotRight.id, x: slotRight.x, y: slotRight.y, rotation: 0 });

  if (weaponId) {
    const wTarget = slotFront || slotTop;
    if (wTarget) {
      components.push({ instanceId: nid('wpn'), componentId: weaponId, slotId: wTarget.id, x: wTarget.x, y: wTarget.y, rotation: 0 });
    }
  }
  if (sensorId) {
    const sTarget = !weaponId && slotFront ? slotFront : slotTop || slotFront;
    if (sTarget) {
      components.push({ instanceId: nid('sns'), componentId: sensorId, slotId: sTarget.id, x: sTarget.x, y: sTarget.y, rotation: 0 });
    }
  }

  const rawExtras = Array.isArray(input.extraIds) ? input.extraIds : ['add_battery_lipo'];
  const extras = Array.from(new Set(rawExtras.filter((eid): eid is string => typeof eid === 'string'))).slice(0, 2);
  extras.forEach((eid, idx) => {
    const validExtra = COMPONENT_CATALOG.find((c) => c.id === eid && c.category === 'additional');
    if (!validExtra) return;
    const target = idx === 0 ? slotRear || slotTop : slotTop || slotRear;
    if (target) {
      components.push({
        instanceId: nid('ext'),
        componentId: validExtra.id,
        slotId: target.id,
        x: target.x,
        y: target.y,
        rotation: 0,
      });
    }
  });

  const t = input.tactic || {};
  const movement = t.movement || 'chase';
  const speed = Math.max(30, Math.min(100, Math.round(Number(t.speed) || 90)));
  const strikeRangePx = Math.max(70, Math.min(550, Math.round(Number(t.strikeRangePx) || 180)));
  const useAbility = t.useAbility !== false;
  const hpBelowPct = Math.max(15, Math.min(85, Math.round(Number(t.hpBelowPct) || 45)));
  const avoidWalls = t.avoidWalls !== false;

  const astLoop: RobotInstruction[] = [];
  const blockNodes: WorkspaceBlockNode[] = [];

  if (movement === 'patrol') {
    const ifNode: WorkspaceBlockNode = {
      type: 'doombot_if_else',
      id: nid('if_p'),
      inputs: {
        COND: { block: { type: 'doombot_obstacle_detected', id: nid('obs') } },
        THEN: { block: { type: 'doombot_turn_right', id: nid('tr'), fields: { ANGLE: 90 } } },
        ELSE: { block: { type: 'doombot_move_forward', id: nid('fw'), fields: { SPEED: speed } } },
      },
    };
    blockNodes.push(ifNode);
    astLoop.push({
      id: nid('ast_if'),
      type: 'IF',
      condition: { kind: 'OBSTACLE_DETECTED' },
      thenBranch: [{ id: nid('ast_tr'), type: 'TURN_RIGHT', angle: 90 }],
      elseBranch: [{ id: nid('ast_fw'), type: 'MOVE_FORWARD', speed }],
    });
  } else if (movement === 'orbit_left' || movement === 'orbit_right') {
    const dir = movement === 'orbit_left' ? 'LEFT' : 'RIGHT';
    blockNodes.push({ type: 'doombot_orbit_enemy', id: nid('orb'), fields: { DIR: dir } });
    astLoop.push({ id: nid('ast_orb'), type: 'ORBIT_ENEMY', direction: dir });
  } else if (movement === 'hold_center') {
    blockNodes.push({ type: 'doombot_hold_center', id: nid('cen') });
    astLoop.push({ id: nid('ast_cen'), type: 'HOLD_CENTER' });
  } else if (movement === 'retreat') {
    blockNodes.push({ type: 'doombot_face_enemy', id: nid('face') });
    blockNodes.push({
      type: 'doombot_if',
      id: nid('if_ret'),
      inputs: {
        COND: { block: { type: 'doombot_enemy_within', id: nid('ew_r'), fields: { DIST: 135 } } },
        THEN: { block: { type: 'doombot_retreat_enemy', id: nid('ret') } },
      },
    });
    astLoop.push({ id: nid('ast_face'), type: 'FACE_ENEMY' });
    astLoop.push({
      id: nid('ast_if_r'),
      type: 'IF',
      condition: { kind: 'ENEMY_WITHIN', distancePx: 135 },
      thenBranch: [{ id: nid('ast_ret'), type: 'RETREAT_FROM_ENEMY' }],
    });
  } else {
    blockNodes.push({ type: 'doombot_chase_enemy', id: nid('chs'), fields: { SPEED: speed } });
    astLoop.push({ id: nid('ast_chs'), type: 'CHASE_ENEMY', speed });
  }

  if (movement !== 'patrol') {
    blockNodes.push({
      type: 'doombot_if',
      id: nid('if_atk'),
      inputs: {
        COND: { block: { type: 'doombot_enemy_within', id: nid('ew'), fields: { DIST: strikeRangePx } } },
        THEN: { block: { type: 'doombot_strike', id: nid('stk') } },
      },
    });
    astLoop.push({
      id: nid('ast_if_atk'),
      type: 'IF',
      condition: { kind: 'ENEMY_WITHIN', distancePx: strikeRangePx },
      thenBranch: [{ id: nid('ast_stk'), type: 'STRIKE' }],
    });

    if (useAbility) {
      blockNodes.push({
        type: 'doombot_if',
        id: nid('if_ab'),
        inputs: {
          COND: { block: { type: 'doombot_hp_below', id: nid('hp'), fields: { PCT: hpBelowPct } } },
          THEN: { block: { type: 'doombot_activate_ability', id: nid('ab') } },
        },
      });
      astLoop.push({
        id: nid('ast_if_ab'),
        type: 'IF',
        condition: { kind: 'HP_BELOW', pct: hpBelowPct },
        thenBranch: [{ id: nid('ast_ab'), type: 'ACTIVATE_ABILITY' }],
      });
    }
  }

  blockNodes.push({ type: 'doombot_wait', id: nid('wt'), fields: { SECONDS: 0.08 } });
  astLoop.push({ id: nid('ast_wt'), type: 'WAIT', seconds: 0.08 });

  const onObstacle: RobotInstruction[] = avoidWalls
    ? [
        { id: nid('obs_b'), type: 'MOVE_BACKWARD', speed: 70 },
        { id: nid('obs_t'), type: 'TURN_RIGHT', angle: 85 },
      ]
    : [];

  const rootBlocks: WorkspaceBlockNode[] = [
    {
      type: 'doombot_when_start',
      id: nid('start'),
      x: 32,
      y: 32,
      next: {
        block: {
          type: 'doombot_forever',
          id: nid('forever'),
          inputs: { DO: { block: chainNodes(blockNodes)! } },
        },
      },
    },
  ];

  if (avoidWalls) {
    const obsChain = chainNodes([
      { type: 'doombot_move_backward', id: nid('obs_blk_b'), fields: { SPEED: 70 } },
      { type: 'doombot_turn_right', id: nid('obs_blk_t'), fields: { ANGLE: 85 } },
    ]);
    rootBlocks.push({
      type: 'doombot_when_obstacle',
      id: nid('when_obs'),
      x: 340,
      y: 32,
      ...(obsChain ? { next: { block: obsChain } } : {}),
    });
  }

  const onStart: RobotInstruction[] = [{ id: nid('loop'), type: 'FOREVER', body: astLoop }];
  const onLowBattery: RobotInstruction[] = [{ id: nid('low_spd'), type: 'SET_MOTOR_SPEED', speed: 55 }];

  const compiled: CompiledRobotProgram = {
    version: 1,
    onStart,
    onObstacle,
    onLowBattery,
    variables: [],
    blockCount: countAstNodes(onStart) + countAstNodes(onObstacle) + countAstNodes(onLowBattery),
  };

  return {
    chassis: validChassis,
    components,
    program: {
      workspaceJson: { blocks: { languageVersion: 0, blocks: rootBlocks } },
      compiled,
    },
  };
}
