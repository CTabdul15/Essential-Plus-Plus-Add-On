import { BlockPermutation, EquipmentSlot, GameMode, InputButton, ButtonState, ItemStack, Player, system, world } from "@minecraft/server";
import { EnchantmentSystem } from "./class.js";
import { clearCooldowns, fallSafe, isGuarded, jumpsUsed } from "./helpers.js";

export const enchantState = { enabled: true };

const tickEvery = 10;
const armorSlots = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
const jumpers = new Set();
const shots = new Map();
let ticks = 0;

function equipment(player, slots) {
	const equippable = player.getComponent("equippable");
	const items = [];
	for (const slot of slots) {
		const item = equippable?.getEquipment(slot);
		if (EnchantmentSystem.canHold(item)) items.push(item);
	}
	return items;
}

function refreshHeld(player) {
	const container = player.getComponent("inventory")?.container;
	const slot = player.selectedSlotIndex;
	const item = container?.getItem(slot);
	if (!item || !EnchantmentSystem.isOutdated(item)) return;
	EnchantmentSystem.updateEnchantmentLore(item);
	container.setItem(slot, item);
}

function run(items, hook, context) {
	for (const item of items) {
		for (const [id, level] of new EnchantmentSystem(item).activeEnchantments()) {
			const handler = EnchantmentSystem.get(id)?.hooks[hook];
			if (!handler) continue;
			try {
				handler({ ...context, item, level });
			} catch (e) {
				console.warn(`[Custom Enchants] ${id}.${hook}: ${e}`);
			}
		}
	}
}

function flagsOf(item) {
	const flags = {};
	for (const [id] of new EnchantmentSystem(item).activeEnchantments()) Object.assign(flags, EnchantmentSystem.get(id)?.flags);
	return flags;
}

world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource, damage }) => {
	if (!enchantState.enabled || !(damage > 0)) return;
	try {
		const attacker = damageSource.damagingEntity;
		if (hurtEntity instanceof Player) run(equipment(hurtEntity, [...armorSlots, EquipmentSlot.Offhand]), "onHurt", { player: hurtEntity, attacker, damage });
		if (!(attacker instanceof Player) || damageSource.cause !== "entityAttack" || !hurtEntity.isValid || isGuarded(hurtEntity)) return;
		run(equipment(attacker, [EquipmentSlot.Mainhand]), "onHit", { player: attacker, target: hurtEntity, damage });
	} catch (e) {}
});

world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
	const killer = damageSource?.damagingEntity;
	if (!enchantState.enabled || !(killer instanceof Player)) return;
	try {
		run(equipment(killer, [EquipmentSlot.Mainhand]), "onKill", { player: killer, dead: deadEntity });
	} catch (e) {}
});

world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
	if (!enchantState.enabled || !(source instanceof Player) || !EnchantmentSystem.canHold(itemStack)) return;
	if (itemStack.typeId === "minecraft:crossbow") shots.set(source.id, { item: itemStack, tick: system.currentTick });
	run([itemStack], "onUse", { player: source });
});

world.afterEvents.itemReleaseUse.subscribe(({ source, itemStack }) => {
	if (!enchantState.enabled || !(source instanceof Player) || !EnchantmentSystem.canHold(itemStack)) return;
	shots.set(source.id, { item: itemStack, tick: system.currentTick });
});

world.afterEvents.projectileHitEntity.subscribe((event) => {
	const shooter = event.source;
	if (!enchantState.enabled || !(shooter instanceof Player)) return;
	const shot = shots.get(shooter.id);
	if (!shot || system.currentTick - shot.tick > 200) return;
	try {
		run([shot.item], "onProjectileHit", { player: shooter, target: event.getEntityHit()?.entity, projectile: event.projectile, location: event.location });
	} catch (e) {}
});

const smelted = {
	"minecraft:raw_iron": "minecraft:iron_ingot",
	"minecraft:raw_gold": "minecraft:gold_ingot",
	"minecraft:raw_copper": "minecraft:copper_ingot",
	"minecraft:iron_ore": "minecraft:iron_ingot",
	"minecraft:deepslate_iron_ore": "minecraft:iron_ingot",
	"minecraft:gold_ore": "minecraft:gold_ingot",
	"minecraft:deepslate_gold_ore": "minecraft:gold_ingot",
	"minecraft:copper_ore": "minecraft:copper_ingot",
	"minecraft:deepslate_copper_ore": "minecraft:copper_ingot",
	"minecraft:ancient_debris": "minecraft:netherite_scrap",
	"minecraft:cobblestone": "minecraft:stone",
	"minecraft:cobbled_deepslate": "minecraft:deepslate",
	"minecraft:sand": "minecraft:glass",
	"minecraft:red_sand": "minecraft:glass",
	"minecraft:netherrack": "minecraft:netherbrick",
	"minecraft:wet_sponge": "minecraft:sponge",
	"minecraft:cactus": "minecraft:green_dye",
	"minecraft:kelp": "minecraft:dried_kelp",
};
const smeltedOf = (id) => smelted[id] ?? (/_(log|wood|stem|hyphae)$/.test(id) ? "minecraft:charcoal" : undefined);

const crops = {
	"minecraft:wheat": { state: "growth", max: 7, seed: "minecraft:wheat_seeds" },
	"minecraft:carrots": { state: "growth", max: 7, seed: "minecraft:carrot" },
	"minecraft:potatoes": { state: "growth", max: 7, seed: "minecraft:potato" },
	"minecraft:beetroot": { state: "growth", max: 7, seed: "minecraft:beetroot_seeds" },
	"minecraft:nether_wart": { state: "age", max: 3, seed: "minecraft:nether_wart" },
};

function handleDrops(player, dimension, location, flags, crop) {
	const center = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
	const drops = dimension.getEntities({ type: "minecraft:item", location: center, maxDistance: 1.5 });
	let replanted = !crop;
	for (const entity of drops) {
		let stack = entity.getComponent("item")?.itemStack;
		if (!stack) continue;
		let changed = false;
		if (!replanted && stack.typeId === crop.seed) {
			replanted = true;
			changed = true;
			stack = stack.amount > 1 ? new ItemStack(stack.typeId, stack.amount - 1) : undefined;
		}
		if (stack && flags.smelt) {
			const result = smeltedOf(stack.typeId);
			if (result) {
				try {
					stack = new ItemStack(result, stack.amount);
					changed = true;
				} catch (e) {}
			}
		}
		if (stack && flags.collect && player.isValid) {
			const rest = player.getComponent("inventory")?.container.addItem(stack);
			stack = rest;
			changed = true;
		}
		if (!changed) continue;
		const at = entity.location;
		entity.remove();
		if (stack) dimension.spawnItem(stack, at);
	}
	if (crop && replanted) {
		try {
			const block = dimension.getBlock(location);
			if (block?.isAir) block.setPermutation(BlockPermutation.resolve(crop.typeId, { [crop.state]: 0 }));
		} catch (e) {}
	}
}

world.beforeEvents.playerBreakBlock.subscribe(({ player, block, itemStack }) => {
	if (!enchantState.enabled || !EnchantmentSystem.canHold(itemStack)) return;
	const flags = flagsOf(itemStack);
	const typeId = block.typeId;
	const location = { ...block.location };
	const dimension = block.dimension;
	let crop;
	if (flags.replant && crops[typeId]) {
		const info = crops[typeId];
		if (block.permutation.getState(info.state) === info.max) crop = { ...info, typeId };
	}
	const snapshot = { typeId, location, dimension, isValid: true };
	system.run(() => {
		try {
			run([itemStack], "onBreak", { player, block: snapshot });
		} catch (e) {}
	});
	if (flags.smelt || flags.collect || crop) {
		if (player.getGameMode() === GameMode.Creative) return;
		system.runTimeout(() => {
			try {
				handleDrops(player, dimension, location, flags, crop);
			} catch (e) {}
		}, 1);
	}
});

const allSlots = [...armorSlots, EquipmentSlot.Mainhand, EquipmentSlot.Offhand];

world.afterEvents.playerButtonInput.subscribe(
	({ player, button }) => {
		if (!enchantState.enabled || !jumpers.has(player.id)) return;
		if (button === InputButton.Sneak) return run(equipment(player, allSlots), "onSneak", { player });
		const inAir = !(player.isOnGround || player.isFlying || player.isGliding || player.isSwimming || player.isInWater);
		run(equipment(player, allSlots), "onJump", { player, inAir });
	},
	{ buttons: [InputButton.Jump, InputButton.Sneak], state: ButtonState.Pressed },
);

system.runInterval(() => {
	if (!enchantState.enabled) return;
	ticks += 2;
	if (ticks % tickEvery === 0) {
		jumpers.clear();
		for (const player of world.getAllPlayers()) {
			try {
				refreshHeld(player);
				if (player.getGameMode() === GameMode.Spectator) continue;
				const worn = equipment(player, allSlots);
				if (worn.some((item) => new EnchantmentSystem(item).activeEnchantments().some(([id]) => EnchantmentSystem.get(id)?.hooks.onJump || EnchantmentSystem.get(id)?.hooks.onSneak))) jumpers.add(player.id);
				run(worn, "onTick", { player });
			} catch (e) {}
		}
	}
	for (const id of [...jumpsUsed.keys()]) {
		const player = world.getEntity(id);
		if (!player?.isValid || player.isOnGround) jumpsUsed.delete(id);
	}
	for (const [id, until] of [...fallSafe]) {
		const player = world.getEntity(id);
		if (!player?.isValid || until < system.currentTick) fallSafe.delete(id);
		else if (until === Infinity && (player.isOnGround || player.isInWater || player.isFlying)) fallSafe.set(id, system.currentTick + 6);
	}
}, 2);

world.beforeEvents.entityHurt.subscribe((event) => {
	if (!fallSafe.size || event.damageSource.cause !== "fall") return;
	if (fallSafe.has(event.hurtEntity.id)) event.cancel = true;
});

world.afterEvents.playerLeave.subscribe(({ playerId }) => {
	jumpsUsed.delete(playerId);
	fallSafe.delete(playerId);
	clearCooldowns(playerId);
	shots.delete(playerId);
	jumpers.delete(playerId);
});
