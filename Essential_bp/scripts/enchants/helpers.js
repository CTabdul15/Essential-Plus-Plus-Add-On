import { system } from "@minecraft/server";

const guarded = new Map();
const cooldowns = new Map();

export const jumpsUsed = new Map();
export const fallSafe = new Map();

export function cooldownReady(key, ticks) {
	if (!(ticks > 0)) return true;
	if ((cooldowns.get(key) ?? 0) > system.currentTick) return false;
	cooldowns.set(key, system.currentTick + ticks);
	return true;
}

export function clearCooldowns(playerId) {
	for (const key of [...cooldowns.keys()]) if (key.startsWith(`${playerId}:`)) cooldowns.delete(key);
}

export function isGuarded(entity) {
	const until = guarded.get(entity.id);
	if (until === undefined) return false;
	if (until < system.currentTick) {
		guarded.delete(entity.id);
		return false;
	}
	return true;
}

export function dealExtraDamage(target, amount, player) {
	if (!target?.isValid || !(amount > 0)) return;
	guarded.set(target.id, system.currentTick + 2);
	try {
		target.applyDamage(amount, { cause: "entityAttack", damagingEntity: player });
	} catch (e) {}
}

export function giveEffect(entity, effect, duration, amplifier, showParticles = true) {
	try {
		const current = entity.getEffect(effect);
		if (current && (current.amplifier > amplifier || (current.amplifier === amplifier && current.duration > duration))) return;
		entity.addEffect(effect, duration, { amplifier, showParticles });
	} catch (e) {}
}

export function keepEffect(entity, effect, amplifier, duration = 40) {
	try {
		const current = entity.getEffect(effect);
		if (current && current.amplifier > amplifier) return;
		if (!current || current.amplifier < amplifier || current.duration < duration - 15) entity.addEffect(effect, duration, { amplifier, showParticles: false });
	} catch (e) {}
}

export const chance = (percent) => Math.random() * 100 < percent;

export const effectIds = [
	"speed",
	"slowness",
	"haste",
	"mining_fatigue",
	"strength",
	"instant_health",
	"instant_damage",
	"jump_boost",
	"nausea",
	"regeneration",
	"resistance",
	"fire_resistance",
	"water_breathing",
	"invisibility",
	"blindness",
	"night_vision",
	"hunger",
	"weakness",
	"poison",
	"wither",
	"health_boost",
	"absorption",
	"saturation",
	"levitation",
	"slow_falling",
	"conduit_power",
	"darkness",
	"infested",
	"oozing",
	"weaving",
	"wind_charged",
];
