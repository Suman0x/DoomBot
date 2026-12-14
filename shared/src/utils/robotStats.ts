import { COMPONENT_MAP } from '../constants/components';
import { PlacedComponent, RobotStats } from '../types';

export function calculateRobotStats(chassisType: string, components: PlacedComponent[]): RobotStats {
  const chassis = COMPONENT_MAP[chassisType] || COMPONENT_MAP['body_basic'];

  let weight = chassis.weight;
  let durability = chassis.durability;
  let speed = chassis.speedBonus;
  let acceleration = chassis.accelerationBonus;
  let batteryCapacity = chassis.batteryBonus;
  let sensorRange = chassis.sensorRangeBonus;
  let stability = chassis.stabilityBonus;
  let movementCount = 0;

  for (const placed of components) {
    const def = COMPONENT_MAP[placed.componentId];
    if (!def || def.category === 'body') continue;

    weight += def.weight;
    durability += def.durability;
    speed += def.speedBonus;
    acceleration += def.accelerationBonus;
    batteryCapacity += def.batteryBonus;
    sensorRange += def.sensorRangeBonus;
    stability += def.stabilityBonus;
    if (def.category === 'movement') {
      movementCount += 1;
    }
  }

  // Physics penalty for heavy weight on speed & acceleration
  const weightPenalty = Math.max(0, (weight - 20) * 0.45);
  // If no movement components are attached, robot can barely crawl
  const driveFactor = movementCount === 0 ? 0.2 : movementCount === 1 ? 0.65 : 1.0;

  const finalSpeed = Math.round(Math.min(100, Math.max(5, (speed - weightPenalty * 0.6) * driveFactor)));
  const finalAccel = Math.round(Math.min(100, Math.max(5, (acceleration - weightPenalty * 0.9) * driveFactor)));
  const finalDurability = Math.round(Math.min(100, Math.max(10, durability)));
  const finalStability = Math.round(Math.min(100, Math.max(10, stability)));
  const finalSensorRange = Math.round(Math.min(450, Math.max(40, sensorRange)));
  const finalBattery = Math.round(Math.max(80, batteryCapacity));

  const performanceScore = Math.round(
    finalSpeed * 2.4 +
      finalAccel * 1.9 +
      finalDurability * 2.0 +
      finalStability * 1.6 +
      Math.min(100, finalSensorRange / 3.2) * 1.4 +
      Math.min(100, finalBattery / 4.0) * 1.2
  );

  return {
    speed: finalSpeed,
    acceleration: finalAccel,
    weight: Math.round(weight * 10) / 10,
    durability: finalDurability,
    batteryCapacity: finalBattery,
    sensorRange: finalSensorRange,
    stability: finalStability,
    performanceScore,
  };
}
