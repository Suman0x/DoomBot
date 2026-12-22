import * as Blockly from 'blockly';

let registered = false;

export function registerDoomBotBlocks() {
  if (registered) return;
  registered = true;

  const definitions = [
    // EVENTS
    {
      type: 'doombot_when_start',
      message0: 'when simulation starts',
      nextStatement: null,
      colour: '#65A30D',
      tooltip: 'Runs when the robot enters the simulation.',
    },
    {
      type: 'doombot_when_obstacle',
      message0: 'when obstacle detected',
      nextStatement: null,
      colour: '#65A30D',
      tooltip: 'Triggers when front sensors detect an obstacle within threshold.',
    },
    {
      type: 'doombot_when_low_battery',
      message0: 'when battery is low (< 25%)',
      nextStatement: null,
      colour: '#65A30D',
      tooltip: 'Triggers once when battery drops below 25%.',
    },

    // MOVEMENT
    {
      type: 'doombot_move_forward',
      message0: 'move forward at speed %1 %%',
      args0: [{ type: 'field_number', name: 'SPEED', value: 80, min: 10, max: 100 }],
      previousStatement: null,
      nextStatement: null,
      colour: '#2563EB',
      tooltip: 'Drives forward using attached motors/wheels.',
    },
    {
      type: 'doombot_move_backward',
      message0: 'move backward at speed %1 %%',
      args0: [{ type: 'field_number', name: 'SPEED', value: 60, min: 10, max: 100 }],
      previousStatement: null,
      nextStatement: null,
      colour: '#2563EB',
      tooltip: 'Reverses the drivetrain.',
    },
    {
      type: 'doombot_turn_left',
      message0: 'turn left %1 °',
      args0: [{ type: 'field_number', name: 'ANGLE', value: 45, min: 5, max: 180 }],
      previousStatement: null,
      nextStatement: null,
      colour: '#2563EB',
      tooltip: 'Rotates counter-clockwise.',
    },
    {
      type: 'doombot_turn_right',
      message0: 'turn right %1 °',
      args0: [{ type: 'field_number', name: 'ANGLE', value: 45, min: 5, max: 180 }],
      previousStatement: null,
      nextStatement: null,
      colour: '#2563EB',
      tooltip: 'Rotates clockwise.',
    },
    {
      type: 'doombot_stop',
      message0: 'stop motors',
      previousStatement: null,
      nextStatement: null,
      colour: '#2563EB',
      tooltip: 'Brings the robot to a halt.',
    },
    {
      type: 'doombot_set_speed',
      message0: 'set motor speed cap %1 %%',
      args0: [{ type: 'field_number', name: 'SPEED', value: 85, min: 10, max: 100 }],
      previousStatement: null,
      nextStatement: null,
      colour: '#2563EB',
      tooltip: 'Sets maximum throttle multiplier.',
    },

    // SENSORS
    {
      type: 'doombot_obstacle_detected',
      message0: 'obstacle detected',
      output: 'Boolean',
      colour: '#0891B2',
      tooltip: 'True if an obstacle is within sensor threshold.',
    },
    {
      type: 'doombot_distance',
      message0: 'distance to obstacle (px)',
      output: 'Number',
      colour: '#0891B2',
      tooltip: 'Returns distance in pixels to nearest obstacle in front.',
    },
    {
      type: 'doombot_distance_left',
      message0: 'left sensor distance (px)',
      output: 'Number',
      colour: '#0891B2',
      tooltip: 'Returns left-angled raycast distance in pixels.',
    },
    {
      type: 'doombot_distance_right',
      message0: 'right sensor distance (px)',
      output: 'Number',
      colour: '#0891B2',
      tooltip: 'Returns right-angled raycast distance in pixels.',
    },
    {
      type: 'doombot_touch_activated',
      message0: 'touch bumper activated',
      output: 'Boolean',
      colour: '#0891B2',
      tooltip: 'True while robot hull or touch bumper is in contact.',
    },
    {
      type: 'doombot_battery_level',
      message0: 'battery level (%)',
      output: 'Number',
      colour: '#0891B2',
      tooltip: 'Current remaining battery percentage (0-100).',
    },

    // LOGIC
    {
      type: 'doombot_if',
      message0: 'if %1 then %2',
      args0: [
        { type: 'input_value', name: 'COND', check: 'Boolean' },
        { type: 'input_statement', name: 'THEN' },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: '#D97706',
    },
    {
      type: 'doombot_if_else',
      message0: 'if %1 then %2 else %3',
      args0: [
        { type: 'input_value', name: 'COND', check: 'Boolean' },
        { type: 'input_statement', name: 'THEN' },
        { type: 'input_statement', name: 'ELSE' },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: '#D97706',
    },
    {
      type: 'doombot_repeat',
      message0: 'repeat %1 times %2',
      args0: [
        { type: 'field_number', name: 'COUNT', value: 4, min: 1, max: 100 },
        { type: 'input_statement', name: 'DO' },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: '#D97706',
    },
    {
      type: 'doombot_forever',
      message0: 'repeat forever %1',
      args0: [{ type: 'input_statement', name: 'DO' }],
      previousStatement: null,
      nextStatement: null,
      colour: '#D97706',
    },
    {
      type: 'doombot_wait',
      message0: 'wait %1 seconds',
      args0: [{ type: 'field_number', name: 'SECONDS', value: 0.5, min: 0.05, max: 10, precision: 0.05 }],
      previousStatement: null,
      nextStatement: null,
      colour: '#D97706',
    },
    {
      type: 'doombot_compare',
      message0: '%1 %2 %3',
      args0: [
        { type: 'input_value', name: 'A', check: 'Number' },
        {
          type: 'field_dropdown',
          name: 'OP',
          options: [
            ['<', 'LT'],
            ['<=', 'LTE'],
            ['=', 'EQ'],
            ['>', 'GT'],
            ['>=', 'GTE'],
          ],
        },
        { type: 'input_value', name: 'B', check: 'Number' },
      ],
      output: 'Boolean',
      inputsInline: true,
      colour: '#D97706',
    },
    {
      type: 'doombot_logic_op',
      message0: '%1 %2 %3',
      args0: [
        { type: 'input_value', name: 'A', check: 'Boolean' },
        {
          type: 'field_dropdown',
          name: 'OP',
          options: [
            ['AND', 'AND'],
            ['OR', 'OR'],
          ],
        },
        { type: 'input_value', name: 'B', check: 'Boolean' },
      ],
      output: 'Boolean',
      inputsInline: true,
      colour: '#D97706',
    },
    {
      type: 'doombot_number',
      message0: '%1',
      args0: [{ type: 'field_number', name: 'VALUE', value: 80 }],
      output: 'Number',
      colour: '#7C3AED',
    },

    // VARIABLES
    {
      type: 'doombot_set_var',
      message0: 'set %1 to %2',
      args0: [
        { type: 'field_input', name: 'VAR', text: 'counter' },
        { type: 'input_value', name: 'VALUE', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#7C3AED',
    },
    {
      type: 'doombot_change_var',
      message0: 'change %1 by %2',
      args0: [
        { type: 'field_input', name: 'VAR', text: 'counter' },
        { type: 'input_value', name: 'DELTA', check: 'Number' },
      ],
      previousStatement: null,
      nextStatement: null,
      inputsInline: true,
      colour: '#7C3AED',
    },
    {
      type: 'doombot_get_var',
      message0: 'var %1',
      args0: [{ type: 'field_input', name: 'VAR', text: 'counter' }],
      output: 'Number',
      colour: '#7C3AED',
    },

    // BATTLE COMBAT
    {
      type: 'doombot_activate_ability',
      message0: 'trigger tactical ability',
      previousStatement: null,
      nextStatement: null,
      colour: '#DC2626',
      tooltip: 'Activates Dash, EMP Pulse, or Kinetic Brace if off cooldown.',
    },
    {
      type: 'doombot_strike',
      message0: 'fire primary weapon / strike',
      previousStatement: null,
      nextStatement: null,
      colour: '#DC2626',
      tooltip: 'Triggers primary weapon: Piston Ram, Plasma Laser, Flame Sweep, or Kinetic Disc.',
    },
    {
      type: 'doombot_strafe_left',
      message0: 'strafe left',
      previousStatement: null,
      nextStatement: null,
      colour: '#DC2626',
      tooltip: 'Sidesteps left while keeping nose aimed forward.',
    },
    {
      type: 'doombot_strafe_right',
      message0: 'strafe right',
      previousStatement: null,
      nextStatement: null,
      colour: '#DC2626',
      tooltip: 'Sidesteps right while keeping nose aimed forward.',
    },
    {
      type: 'doombot_ability_ready',
      message0: 'tactical ability ready',
      output: 'Boolean',
      colour: '#DC2626',
      tooltip: 'True when the robot tactical ability cooldown is ready.',
    },
    {
      type: 'doombot_enemy_distance',
      message0: 'enemy distance (px)',
      output: 'Number',
      colour: '#DC2626',
      tooltip: 'Distance in pixels to rival robot in Battle Arena.',
    },
    {
      type: 'doombot_enemy_angle',
      message0: 'enemy bearing angle (°)',
      output: 'Number',
      colour: '#DC2626',
      tooltip: 'Relative angle (-180 to 180) toward rival robot.',
    },
    {
      type: 'doombot_self_hp',
      message0: 'my hull HP (%)',
      output: 'Number',
      colour: '#DC2626',
      tooltip: 'Remaining hull integrity percentage in Battle Arena.',
    },
    {
      type: 'doombot_arena_center_dist',
      message0: 'distance from arena center (px)',
      output: 'Number',
      colour: '#DC2626',
      tooltip: 'Useful in Robot Sumo to stay inside the 215px ring.',
    },

    // SMART QUICK-AI BLOCKS (Beginner-friendly 1-block maneuvers & conditions)
    {
      type: 'doombot_face_enemy',
      message0: 'aim & face enemy',
      previousStatement: null,
      nextStatement: null,
      colour: '#059669',
      tooltip: 'Automatically turns smoothly to keep your front weapon aimed at the rival.',
    },
    {
      type: 'doombot_chase_enemy',
      message0: 'chase enemy at speed %1 %%',
      args0: [{ type: 'field_number', name: 'SPEED', value: 90, min: 20, max: 100 }],
      previousStatement: null,
      nextStatement: null,
      colour: '#059669',
      tooltip: 'Steers toward the rival robot and drives forward to close distance.',
    },
    {
      type: 'doombot_orbit_enemy',
      message0: 'circle-strafe enemy %1',
      args0: [
        {
          type: 'field_dropdown',
          name: 'DIR',
          options: [
            ['left', 'LEFT'],
            ['right', 'RIGHT'],
          ],
        },
      ],
      previousStatement: null,
      nextStatement: null,
      colour: '#059669',
      tooltip: 'Orbits around the opponent while keeping weapons aimed forward.',
    },
    {
      type: 'doombot_hold_center',
      message0: 'hold arena center',
      previousStatement: null,
      nextStatement: null,
      colour: '#059669',
      tooltip: 'Drives toward the center ring and dodges walls (ideal for Sumo / King).',
    },
    {
      type: 'doombot_retreat_enemy',
      message0: 'evade / back away from enemy',
      previousStatement: null,
      nextStatement: null,
      colour: '#059669',
      tooltip: 'Reverses and strafes away from rival pressure.',
    },
    {
      type: 'doombot_enemy_within',
      message0: 'enemy within %1 px',
      args0: [{ type: 'field_number', name: 'DIST', value: 180, min: 30, max: 600 }],
      output: 'Boolean',
      colour: '#059669',
      tooltip: 'True when rival robot is within the specified pixel distance.',
    },
    {
      type: 'doombot_hp_below',
      message0: 'my HP below %1 %%',
      args0: [{ type: 'field_number', name: 'PCT', value: 45, min: 5, max: 99 }],
      output: 'Boolean',
      colour: '#059669',
      tooltip: 'True when your robot hull integrity drops below the given %.',
    },
  ];

  Blockly.defineBlocksWithJsonArray(definitions);
}

export const DOOMBOT_TOOLBOX = {
  kind: 'categoryToolbox',
  contents: [
    {
      kind: 'category',
      name: 'Quick AI',
      colour: '#059669',
      contents: [
        { kind: 'block', type: 'doombot_chase_enemy' },
        { kind: 'block', type: 'doombot_face_enemy' },
        { kind: 'block', type: 'doombot_orbit_enemy' },
        { kind: 'block', type: 'doombot_hold_center' },
        { kind: 'block', type: 'doombot_retreat_enemy' },
        { kind: 'block', type: 'doombot_enemy_within' },
        { kind: 'block', type: 'doombot_hp_below' },
        { kind: 'block', type: 'doombot_strike' },
        { kind: 'block', type: 'doombot_activate_ability' },
      ],
    },
    {
      kind: 'category',
      name: 'Events',
      colour: '#65A30D',
      contents: [
        { kind: 'block', type: 'doombot_when_start' },
        { kind: 'block', type: 'doombot_when_obstacle' },
        { kind: 'block', type: 'doombot_when_low_battery' },
      ],
    },
    {
      kind: 'category',
      name: 'Movement',
      colour: '#2563EB',
      contents: [
        { kind: 'block', type: 'doombot_move_forward' },
        { kind: 'block', type: 'doombot_move_backward' },
        { kind: 'block', type: 'doombot_turn_left' },
        { kind: 'block', type: 'doombot_turn_right' },
        { kind: 'block', type: 'doombot_stop' },
        { kind: 'block', type: 'doombot_set_speed' },
      ],
    },
    {
      kind: 'category',
      name: 'Sensors',
      colour: '#0891B2',
      contents: [
        { kind: 'block', type: 'doombot_obstacle_detected' },
        { kind: 'block', type: 'doombot_distance' },
        { kind: 'block', type: 'doombot_distance_left' },
        { kind: 'block', type: 'doombot_distance_right' },
        { kind: 'block', type: 'doombot_touch_activated' },
        { kind: 'block', type: 'doombot_battery_level' },
      ],
    },
    {
      kind: 'category',
      name: 'Logic',
      colour: '#D97706',
      contents: [
        { kind: 'block', type: 'doombot_if' },
        { kind: 'block', type: 'doombot_if_else' },
        { kind: 'block', type: 'doombot_repeat' },
        { kind: 'block', type: 'doombot_forever' },
        { kind: 'block', type: 'doombot_wait' },
        { kind: 'block', type: 'doombot_compare' },
        { kind: 'block', type: 'doombot_logic_op' },
        { kind: 'block', type: 'doombot_number' },
      ],
    },
    {
      kind: 'category',
      name: 'Variables',
      colour: '#7C3AED',
      contents: [
        { kind: 'block', type: 'doombot_set_var' },
        { kind: 'block', type: 'doombot_change_var' },
        { kind: 'block', type: 'doombot_get_var' },
      ],
    },
    {
      kind: 'category',
      name: 'Battle Combat',
      colour: '#DC2626',
      contents: [
        { kind: 'block', type: 'doombot_strike' },
        { kind: 'block', type: 'doombot_activate_ability' },
        { kind: 'block', type: 'doombot_strafe_left' },
        { kind: 'block', type: 'doombot_strafe_right' },
        { kind: 'block', type: 'doombot_ability_ready' },
        { kind: 'block', type: 'doombot_enemy_distance' },
        { kind: 'block', type: 'doombot_enemy_angle' },
        { kind: 'block', type: 'doombot_self_hp' },
        { kind: 'block', type: 'doombot_arena_center_dist' },
      ],
    },
  ],
};

export const DOOMBOT_BLOCKLY_THEME = Blockly.Theme.defineTheme('doombot_dark', {
  name: 'doombot_dark',
  base: Blockly.Themes.Classic,
  fontStyle: {
    family: "'Geist', -apple-system, BlinkMacSystemFont, sans-serif",
    weight: '500',
    size: 12,
  },
  componentStyles: {
    workspaceBackgroundColour: '#08080A',
    toolboxBackgroundColour: '#101013',
    toolboxForegroundColour: '#FFFFFF',
    flyoutBackgroundColour: '#131317',
    flyoutForegroundColour: '#FFFFFF',
    flyoutOpacity: 0.98,
    scrollbarColour: '#24242B',
    insertionMarkerColour: '#FFFFFF',
    insertionMarkerOpacity: 0.5,
  },
});
