import { chance, cooldownReady, dealExtraDamage, fallSafe, giveEffect, jumpsUsed, keepEffect } from "./helpers.js";

const effectParam = { key: "effect", type: "effect", label: "Effect", default: "poison" };
const durationParam = { key: "duration", type: "slider", label: "Duration (seconds)", min: 1, max: 30, step: 1, default: 3 };
const chanceParam = { key: "chance", type: "slider", label: "Chance per Level (%%%)", min: 1, max: 100, step: 1, default: 15 };
const amplifierParam = { key: "amplifier", type: "slider", label: "Effect Level at Enchant Level I", min: 1, max: 5, step: 1, default: 1 };

const cooldownParam = { key: "cooldown", type: "slider", label: "Cooldown (seconds, 0 = none)", min: 0, max: 120, step: 1, default: 0 };
const selfEffectParam = { ...effectParam, label: "Effect (on you)", default: "speed" };

const ready = (player, id, params) => cooldownReady(`${player.id}:${id}`, (Number(params.cooldown) || 0) * 20);

export const triggers = {
	hit: { label: "You hit a mob or player", hook: "onHit", target: "target" },
	arrow: { label: "Your arrow hits something", hook: "onProjectileHit", target: "target" },
	kill: { label: "You kill something", hook: "onKill", target: "dead" },
	hurt: { label: "You get hit", hook: "onHurt", target: "attacker" },
	jump: { label: "You jump", hook: "onJump" },
	air_jump: { label: "You press jump in the air", hook: "onJump", air: true },
	sneak: { label: "You start sneaking", hook: "onSneak" },
	mine: { label: "You break a block", hook: "onBreak" },
	tick: { label: "Every second while equipped", hook: "onTick", every: 20 },
};

function runCommand(entity, command) {
	try {
		if (entity?.isValid) entity.runCommand(command);
	} catch (e) {
		console.warn(`[Custom Enchants] Command failed: ${command} (${e})`);
	}
}

const amplifierFor = (params, level) => Math.max(0, (Number(params.amplifier) || 1) - 1 + level - 1);

export const templates = {
	hit_effect: {
		icon: "textures/items/iron_sword",
		label: "Effect on Hit",
		description: "Melee hits can give the target an effect.",
		params: [effectParam, durationParam, chanceParam, amplifierParam],
		build: (params) => ({
			onHit: ({ target, level }) => {
				if (chance(params.chance * level)) giveEffect(target, params.effect, params.duration * 20, amplifierFor(params, level));
			},
		}),
	},
	arrow_effect: {
		icon: "textures/items/arrow",
		label: "Effect on Arrow Hit",
		description: "Arrows and other projectiles can give the target an effect.",
		params: [effectParam, durationParam, chanceParam, amplifierParam],
		build: (params) => ({
			onProjectileHit: ({ target, level }) => {
				if (target && chance(params.chance * level)) giveEffect(target, params.effect, params.duration * 20, amplifierFor(params, level));
			},
		}),
	},
	worn_effect: {
		icon: "textures/items/iron_chestplate",
		label: "Effect While Equipped",
		description: "You have an effect while you wear or hold the item.",
		params: [{ ...effectParam, default: "speed" }, amplifierParam],
		build: (params) => ({
			onTick: ({ player, level }) => keepEffect(player, params.effect, amplifierFor(params, level), params.effect === "night_vision" ? 300 : 40),
		}),
	},
	hurt_effect: {
		icon: "textures/ui/es_shield_icon",
		label: "Effect on Attacker",
		description: "When you get hit, the attacker can get an effect (like Thorns).",
		params: [{ ...effectParam, default: "slowness" }, durationParam, chanceParam, amplifierParam],
		build: (params) => ({
			onHurt: ({ attacker, level }) => {
				if (attacker?.isValid && chance(params.chance * level)) giveEffect(attacker, params.effect, params.duration * 20, amplifierFor(params, level));
			},
		}),
	},
	bonus_damage: {
		icon: "textures/items/blaze_powder",
		label: "Bonus Damage",
		description: "Extra damage against some mobs (like Smite or Bane of Arthropods).",
		params: [
			{ key: "families", type: "text", label: "Mob Families (comma separated, empty = all)", default: "undead" },
			{ key: "percent", type: "slider", label: "Extra Damage per Level (%%%)", min: 5, max: 100, step: 5, default: 20 },
		],
		build: (params) => {
			const families = String(params.families ?? "")
				.split(",")
				.map((family) => family.trim())
				.filter(Boolean);
			return {
				onHit: ({ player, target, damage, level }) => {
					if (families.length && !target.matches({ families })) return;
					dealExtraDamage(target, (damage * params.percent * level) / 100, player);
				},
			};
		},
	},
	kill_xp: {
		icon: "textures/items/experience_bottle",
		label: "XP on Kill",
		description: "Killing mobs gives extra XP.",
		params: [{ key: "xp", type: "slider", label: "Extra XP per Level", min: 1, max: 20, step: 1, default: 2 }],
		build: (params) => ({
			onKill: ({ player, level }) => player.addExperience(params.xp * level),
		}),
	},
	extra_jump: {
		icon: "textures/items/feather",
		label: "Extra Jump",
		description: "Press jump in the air to jump again (one more jump per level), like Double Jump.",
		params: [
			{ key: "power", type: "slider", label: "Jump Power", min: 3, max: 15, step: 1, default: 6 },
			{ key: "push", type: "slider", label: "Forward Push", min: 0, max: 10, step: 1, default: 3 },
		],
		build: (params) => ({
			onJump: ({ player, level, inAir }) => {
				if (!inAir) return;
				const used = jumpsUsed.get(player.id) ?? 0;
				if (used >= level) return;
				jumpsUsed.set(player.id, used + 1);
				fallSafe.set(player.id, Infinity);
				const view = player.getViewDirection();
				const movement = player.inputInfo.getMovementVector();
				const push = Math.hypot(movement.x, movement.y) > 0.1 ? Number(params.push) / 10 : 0;
				player.applyKnockback({ x: view.x * push, z: view.z * push }, Number(params.power) / 10);
				player.dimension.spawnParticle("minecraft:wind_explosion_emitter", player.location);
				CTsAPI.utils.playSound(player, "wind_charge.burst", { volume: 0.4, pitch: 1.4 });
			},
		}),
	},
	jump_effect: {
		icon: "textures/items/rabbit_foot",
		label: "Effect on Jump",
		description: "Jumping gives you an effect (for example a short speed boost).",
		params: [selfEffectParam, durationParam, amplifierParam, cooldownParam],
		build: (params) => ({
			onJump: ({ player, level }) => {
				if (ready(player, "jump_effect", params)) giveEffect(player, params.effect, params.duration * 20, amplifierFor(params, level));
			},
		}),
	},
	sneak_effect: {
		icon: "textures/items/leather_boots",
		label: "Effect While Sneaking",
		description: "You have an effect while you sneak (for example invisibility).",
		params: [{ ...selfEffectParam, default: "invisibility" }, amplifierParam],
		build: (params) => ({
			onTick: ({ player, level }) => {
				if (player.isSneaking) keepEffect(player, params.effect, amplifierFor(params, level), 30);
			},
		}),
	},
	low_health: {
		icon: "textures/items/apple_golden",
		label: "Effect on Low Health",
		description: "When you get hit and your health is low, you get an effect.",
		params: [{ ...selfEffectParam, default: "resistance" }, durationParam, amplifierParam, { key: "health", type: "slider", label: "Health Below (%%%)", min: 10, max: 90, step: 5, default: 30 }, { ...cooldownParam, default: 60 }],
		build: (params) => ({
			onHurt: ({ player, level }) => {
				const health = player.getComponent("minecraft:health");
				if (!health || health.currentValue <= 0 || health.currentValue > (health.effectiveMax * params.health) / 100) return;
				if (ready(player, "low_health", params)) giveEffect(player, params.effect, params.duration * 20, amplifierFor(params, level));
			},
		}),
	},
	kill_effect: {
		icon: "textures/items/iron_axe",
		label: "Effect on Kill",
		description: "Killing a mob or player gives you an effect.",
		params: [{ ...selfEffectParam, default: "regeneration" }, durationParam, amplifierParam],
		build: (params) => ({
			onKill: ({ player, level }) => giveEffect(player, params.effect, params.duration * 20, amplifierFor(params, level)),
		}),
	},
	mine_effect: {
		icon: "textures/items/gold_pickaxe",
		label: "Effect on Mining",
		description: "Breaking blocks can give you an effect (for example haste).",
		params: [{ ...selfEffectParam, default: "haste" }, durationParam, chanceParam, amplifierParam],
		build: (params) => ({
			onBreak: ({ player, level }) => {
				if (chance(params.chance * level)) giveEffect(player, params.effect, params.duration * 20, amplifierFor(params, level));
			},
		}),
	},
	command: {
		icon: "textures/blocks/command_block_front_mipmap",
		label: "Run Command",
		description: "Runs a command when something happens: hit, arrow hit, kill, get hit, jump, sneak, mining or every second. Use [level] and [player] in the command.",
		params: [
			{ key: "trigger", type: "choice", label: "When", options: Object.keys(triggers), labels: Object.values(triggers).map((trigger) => trigger.label), default: "hit" },
			{ key: "command", type: "text", label: "Command (without /)\n§7[level] = the enchant level (1, 2, 3...)\n§7[player] = your name\n§8Examples:\n§7effect @s speed 5 [level]\n§7give @s diamond [level]\n§7say [player] used level [level]", default: "particle minecraft:heart_particle ~ ~1 ~" },
			{ key: "target", type: "choice", label: "Run As", options: ["player", "target"], labels: ["You", "The other mob or player (hit, arrow, kill, get hit)"], default: "player" },
			{ ...chanceParam, label: "Chance per Level (%%%)", default: 100 },
			cooldownParam,
		],
		build: (params) => {
			const trigger = triggers[params.trigger] ?? triggers.hit;
			return {
				[trigger.hook]: (context) => {
					const { player, level } = context;
					if (trigger.air && !context.inAir) return;
					if (trigger.every && !cooldownReady(`${player.id}:every:${params.command}`, trigger.every - 1)) return;
					if (!chance(params.chance * level) || !ready(player, `command:${params.command}`, params)) return;
					const command = String(params.command ?? "")
						.replace(/^\//, "")
						.replace(/\[level\]|%level%|\{level\}/g, String(level))
						.replace(/\[player\]|%player%|\{player\}/g, player.name);
					if (!command) return;
					const other = trigger.target ? context[trigger.target] : undefined;
					if (params.target === "target" && other) {
						if (other.isValid) return runCommand(other, command);
						let at = context.location ?? player.location;
						try {
							at = other.location;
						} catch (e) {}
						const { x, y, z } = at;
						return runCommand(player, `execute positioned ${x} ${y} ${z} run ${command}`);
					}
					runCommand(player, command);
				},
			};
		},
	},
	mine_xp: {
		icon: "textures/items/iron_pickaxe",
		label: "XP on Mining",
		description: "Breaking blocks can give extra XP.",
		params: [
			{ key: "blocks", type: "text", label: "Block Name Contains (empty = all)", default: "_ore" },
			{ key: "xp", type: "slider", label: "Extra XP per Level", min: 1, max: 20, step: 1, default: 1 },
			{ ...chanceParam, default: 50 },
		],
		build: (params) => ({
			onBreak: ({ player, block, level }) => {
				if (params.blocks && !block.typeId.includes(params.blocks)) return;
				if (chance(params.chance * level)) player.addExperience(params.xp * level);
			},
		}),
	},
};

