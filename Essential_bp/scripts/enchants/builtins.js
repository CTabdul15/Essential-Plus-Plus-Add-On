import { ItemStack, system } from "@minecraft/server";
import { EnchantmentSystem } from "./class.js";
import { chance, dealExtraDamage, fallSafe, giveEffect, jumpsUsed, keepEffect } from "./helpers.js";
const lifelineReady = new Map();

EnchantmentSystem.registerEnchantment("sweeping_edge", {
	name: "Sweeping Edge",
	maxLevel: 3,
	rarity: 2,
	applicable: ["sword"],
	description: "Hits also damage mobs right next to the target, like in Java Edition.",
	onHit: ({ player, target, damage, level }) => {
		if (player.isSprinting) return;
		try {
			const view = player.getViewDirection();
			const flat = Math.hypot(view.x, view.z) || 1;
			player.dimension.spawnParticle("es:sweep_attack", { x: player.location.x + view.x / flat, y: player.location.y + 0.9, z: player.location.z + view.z / flat });
		} catch (e) {}
		const amount = 1 + damage * (level / (level + 1));
		const nearby = target.dimension.getEntities({ location: target.location, maxDistance: 2.5, excludeFamilies: ["player", "inanimate"], excludeTypes: ["minecraft:item", "minecraft:xp_orb", "minecraft:armor_stand"] });
		let hit = false;
		for (const entity of nearby) {
			if (entity.id === target.id) continue;
			if (entity.getComponent("minecraft:tameable")?.isTamed || entity.matches({ families: ["villager"] })) continue;
			dealExtraDamage(entity, amount, player);
			hit = true;
		}
		if (hit) CTsAPI.utils.playSound(player, "game.player.attack.strong", { volume: 0.6, pitch: 1.3 }, target.location);
	},
});

EnchantmentSystem.registerEnchantment("cleaving", {
	name: "Cleaving",
	maxLevel: 3,
	rarity: 1,
	applicable: ["axe"],
	description: "Axe hits deal 1 extra damage per level.",
	onHit: ({ player, target, level }) => dealExtraDamage(target, level, player),
});

EnchantmentSystem.registerEnchantment("lifesteal", {
	name: "Lifesteal",
	maxLevel: 3,
	rarity: 2,
	applicable: ["sword", "axe"],
	description: "Heals you for 10% of your damage per level.",
	onHit: ({ player, damage, level }) => {
		const health = player.getComponent("minecraft:health");
		if (health && health.currentValue > 0) health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + damage * 0.1 * level));
	},
});

EnchantmentSystem.registerEnchantment("poison_aspect", {
	name: "Poison Aspect",
	maxLevel: 2,
	rarity: 1,
	applicable: ["sword"],
	conflicts: ["frost_aspect", "wither_aspect"],
	description: "Hits poison the target.",
	onHit: ({ target, level }) => giveEffect(target, "poison", 40 + 40 * level, level - 1),
});

EnchantmentSystem.registerEnchantment("frost_aspect", {
	name: "Frost Aspect",
	maxLevel: 2,
	rarity: 1,
	applicable: ["sword"],
	conflicts: ["poison_aspect", "wither_aspect"],
	description: "Hits slow the target down.",
	onHit: ({ target, level }) => giveEffect(target, "slowness", 40 + 20 * level, level),
});

EnchantmentSystem.registerEnchantment("wither_aspect", {
	name: "Wither Aspect",
	maxLevel: 2,
	rarity: 3,
	applicable: ["sword"],
	conflicts: ["poison_aspect", "frost_aspect"],
	description: "Hits wither the target.",
	onHit: ({ target, level }) => giveEffect(target, "wither", 40 + 20 * level, level - 1),
});

const heads = {
	"minecraft:zombie": "minecraft:zombie_head",
	"minecraft:husk": "minecraft:zombie_head",
	"minecraft:drowned": "minecraft:zombie_head",
	"minecraft:skeleton": "minecraft:skeleton_skull",
	"minecraft:stray": "minecraft:skeleton_skull",
	"minecraft:bogged": "minecraft:skeleton_skull",
	"minecraft:wither_skeleton": "minecraft:wither_skeleton_skull",
	"minecraft:creeper": "minecraft:creeper_head",
	"minecraft:piglin": "minecraft:piglin_head",
	"minecraft:piglin_brute": "minecraft:piglin_head",
	"minecraft:player": "minecraft:player_head",
};

EnchantmentSystem.registerEnchantment("beheading", {
	name: "Beheading",
	maxLevel: 3,
	rarity: 2,
	applicable: ["sword", "axe"],
	description: "Mobs and players you kill can drop their head (5% per level).",
	onKill: ({ dead, level }) => {
		const head = heads[dead.typeId];
		if (head && chance(5 * level)) dead.dimension.spawnItem(new ItemStack(head, 1), dead.location);
	},
});

EnchantmentSystem.registerEnchantment("smelting", {
	name: "Smelting",
	maxLevel: 1,
	rarity: 2,
	applicable: ["pickaxe", "shovel", "axe"],
	description: "Mined blocks drop smelted (ores give ingots, sand gives glass, logs give charcoal).",
	flags: { smelt: true },
});

EnchantmentSystem.registerEnchantment("telekinesis", {
	name: "Telekinesis",
	maxLevel: 1,
	rarity: 1,
	applicable: ["pickaxe", "shovel", "axe", "hoe", "shears"],
	description: "Mined blocks drop straight into your inventory.",
	flags: { collect: true },
});

EnchantmentSystem.registerEnchantment("replenish", {
	name: "Replenish",
	maxLevel: 1,
	rarity: 1,
	applicable: ["hoe"],
	description: "Harvesting fully grown crops plants them again.",
	flags: { replant: true },
});

EnchantmentSystem.registerEnchantment("wisdom", {
	name: "Wisdom",
	maxLevel: 3,
	rarity: 1,
	applicable: ["pickaxe"],
	description: "Mining ores gives extra XP.",
	onBreak: ({ player, block, level }) => {
		if (block.typeId.endsWith("_ore") || block.typeId === "minecraft:ancient_debris") player.addExperience(level * 2);
	},
});

EnchantmentSystem.registerEnchantment("double_jump", {
	name: "Double Jump",
	maxLevel: 2,
	rarity: 3,
	applicable: ["boots"],
	description: "Press jump again in the air to jump once more (twice at level II).",
	onJump: ({ player, level, inAir }) => {
		if (!inAir) return;
		const used = jumpsUsed.get(player.id) ?? 0;
		if (used >= level) return;
		jumpsUsed.set(player.id, used + 1);
		fallSafe.set(player.id, Infinity);
		const view = player.getViewDirection();
		const movement = player.inputInfo.getMovementVector();
		const push = Math.hypot(movement.x, movement.y) > 0.1 ? 0.35 : 0;
		player.applyKnockback({ x: view.x * push, z: view.z * push }, 0.55);
		player.dimension.spawnParticle("minecraft:wind_explosion_emitter", player.location);
		CTsAPI.utils.playSound(player, "wind_charge.burst", { volume: 0.4, pitch: 1.4 });
	},
});

EnchantmentSystem.registerEnchantment("swiftness", {
	name: "Swiftness",
	maxLevel: 2,
	rarity: 1,
	applicable: ["boots"],
	description: "You run faster while wearing these boots.",
	onTick: ({ player, level }) => keepEffect(player, "speed", level - 1),
});

EnchantmentSystem.registerEnchantment("leaping", {
	name: "Leaping",
	maxLevel: 2,
	rarity: 1,
	applicable: ["leggings"],
	description: "You jump higher while wearing these leggings.",
	onTick: ({ player, level }) => keepEffect(player, "jump_boost", level - 1),
});

EnchantmentSystem.registerEnchantment("night_vision", {
	name: "Night Vision",
	maxLevel: 1,
	rarity: 2,
	applicable: ["helmet"],
	description: "You see in the dark while wearing this helmet.",
	onTick: ({ player }) => keepEffect(player, "night_vision", 0, 300),
});

EnchantmentSystem.registerEnchantment("lifeline", {
	name: "Lifeline",
	maxLevel: 2,
	rarity: 2,
	applicable: ["chestplate"],
	description: "Below 30% health you get regeneration and absorption. Recharges after 90 seconds (60 at level II).",
	onHurt: ({ player, level }) => {
		const health = player.getComponent("minecraft:health");
		if (!health || health.currentValue <= 0 || health.currentValue > health.effectiveMax * 0.3) return;
		if ((lifelineReady.get(player.id) ?? 0) > system.currentTick) return;
		lifelineReady.set(player.id, system.currentTick + (level >= 2 ? 1200 : 1800));
		giveEffect(player, "regeneration", 100, level);
		giveEffect(player, "absorption", 400, level - 1);
		CTsAPI.utils.playSound(player, "random.totem", { volume: 0.4, pitch: 1.6 });
		CTsAPI.utils.actionBar(player, "§6Lifeline §7saved you!");
	},
});

EnchantmentSystem.registerEnchantment("soulbound", {
	name: "Soulbound",
	maxLevel: 1,
	rarity: 3,
	applicable: ["any"],
	description: "You keep this item when you die.",
	onApply: ({ item }) => (item.keepOnDeath = true),
	onRemove: ({ item }) => (item.keepOnDeath = false),
});
