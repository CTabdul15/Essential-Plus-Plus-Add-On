import { EquipmentSlot, GameMode, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";
import { buildBlock, dvFields, dvPrefix, onHudReset, sendHud } from "../ui/hud_channel.js";
import { animatedTextures } from "../ui/block_icons.js";
import { itemIcon } from "../ui/item_icons.js";
import "../ui/item_mirror.js";

const armorSlots = [
	{ slot: EquipmentSlot.Head, cell: "h", empty: "textures/ui/empty_armor_slot_helmet" },
	{ slot: EquipmentSlot.Chest, cell: "c", empty: "textures/ui/empty_armor_slot_chestplate" },
	{ slot: EquipmentSlot.Legs, cell: "l", empty: "textures/ui/empty_armor_slot_leggings" },
	{ slot: EquipmentSlot.Feet, cell: "b", empty: "textures/ui/empty_armor_slot_boots" },
];
const rangedWeapons = new Set(["minecraft:bow", "minecraft:crossbow"]);
const updateEvery = 4;
const idleTicks = 10;

const isEnchanted = (item) => {
	try {
		return (item.getComponent("minecraft:enchantable")?.getEnchantments()?.length ?? 0) > 0;
	} catch (e) {
		return false;
	}
};

const isCreative = (player) => {
	try {
		return player.getGameMode() === GameMode.Creative;
	} catch (e) {
		return false;
	}
};

function durabilityOf(item) {
	try {
		const durability = item?.getComponent("minecraft:durability");
		if (!durability || durability.maxDurability <= 0) return undefined;
		return { left: Math.max(0, durability.maxDurability - durability.damage), max: durability.maxDurability };
	} catch (e) {
		return undefined;
	}
}

class DurabilityViewerModule extends Module {
	constructor() {
		super(
			"Durability Viewer",
			"Shows the durability of your armor and held item and your arrows next to the hotbar.",
			"Helmet and chestplate show left of the hotbar, leggings and boots on the right. The held item's durability shows above its slot and bows and crossbows show how many arrows you have. Every part can be turned off.",
			false,
			"textures/items/diamond_chestplate",
		);
		this.settings = {
			showArmor: { type: "toggle", label: "Armor Durability", tooltip: "Shows your armor with its durability next to the hotbar (helmet and chestplate left, leggings and boots right)." },
			showHeld: { type: "toggle", label: "Held Item Durability", tooltip: "Shows the durability of the item in your hand above its hotbar slot." },
			showArrows: { type: "toggle", label: "Arrow Count", tooltip: "Shows how many arrows you have on bows and crossbows in the hotbar." },
			showNoArrows: { type: "toggle", label: "Show 0 Arrows", tooltip: "Shows a red 0 on bows and crossbows when you have no arrows. Off hides the number then." },
			colorByDamage: { type: "toggle", label: "Color by Damage", tooltip: "Numbers go from green to yellow, orange and red as the item gets damaged. Off shows them in white." },
			numberFormat: { type: "dropdown", label: "Number Format", tooltip: "Uses left (like 245) or percent left (like 63%).", options: ["Uses Left", "Percent"] },
			hideFull: { type: "toggle", label: "Hide Undamaged Items", tooltip: "Only shows the number once an item has taken damage." },
		};
		this.isEnabled = true;
		this.showArmor = true;
		this.showHeld = true;
		this.showArrows = true;
		this.showNoArrows = true;
		this.colorByDamage = true;
		this.numberFormat = 0;
		this.hideFull = false;
	}

	onUnload() {
		hotbarHud.refreshAll();
	}

	onLoad() {
		hotbarHud.refreshAll();
	}

	number(item) {
		const durability = durabilityOf(item);
		if (!durability) return "";
		if (this.hideFull && durability.left >= durability.max) return "";
		const share = durability.left / durability.max;
		const color = !this.colorByDamage ? "§f" : share > 0.6 ? "§a" : share > 0.3 ? "§e" : share > 0.15 ? "§6" : "§c";
		const value = this.numberFormat === 1 ? `${Math.floor(share * 100)}%` : String(durability.left);
		return color + value;
	}

	fill(player, equippable, values, items) {
		if (isCreative(player)) return;
		if (this.showArmor) {
			for (const { slot, cell, empty } of armorSlots) {
				const item = equippable.getEquipment(slot);
				if (!item || !durabilityOf(item)) continue;
				values[`${cell}i`] = itemIcon(item) || empty;
				values[`${cell}t`] = this.number(item);
				items[cell] = item;
			}
		}
		if (this.showHeld) values.mt = this.number(equippable.getEquipment(EquipmentSlot.Mainhand));
		if (this.showArrows) values.at = this.arrows(player, equippable);
	}

	arrows(player, equippable) {
		const container = player.getComponent("inventory")?.container;
		if (!container) return "";
		let hasRanged = rangedWeapons.has(equippable.getEquipment(EquipmentSlot.Offhand)?.typeId);
		for (let i = 0; i < 9 && !hasRanged; i++) hasRanged = rangedWeapons.has(container.getItem(i)?.typeId);
		if (!hasRanged) return "";
		let count = 0;
		for (let i = 0; i < container.size; i++) {
			const item = container.getItem(i);
			if (item?.typeId === "minecraft:arrow") count += item.amount;
		}
		const offhand = equippable.getEquipment(EquipmentSlot.Offhand);
		if (offhand?.typeId === "minecraft:arrow") count += offhand.amount;
		if (count === 0) return this.showNoArrows ? "§c0" : "";
		return `§f${count}`;
	}
}

class OffhandSlotModule extends Module {
	constructor() {
		super(
			"Offhand Slot",
			"Shows the item in your offhand in a slot left of the hotbar, like in Java Edition.",
			"While you hold something in your offhand, a slot with that item shows left of your hotbar, with its amount or durability.",
			false,
			"textures/ui/empty_armor_slot_shield",
		);
		this.settings = {
			alwaysShow: { type: "toggle", label: "Always Show", tooltip: "Also shows the empty slot when your offhand is empty." },
			showNumber: { type: "toggle", label: "Show Amount / Durability", tooltip: "Shows the stack size, or the durability for tools and shields." },
		};
		this.isEnabled = true;
		this.alwaysShow = false;
		this.showNumber = true;
	}

	onUnload() {
		hotbarHud.refreshAll();
	}

	onLoad() {
		hotbarHud.refreshAll();
	}

	fill(player, equippable, values, items) {
		const item = equippable.getEquipment(EquipmentSlot.Offhand);
		if (!item) {
			if (this.alwaysShow) values.of = "y";
			return;
		}
		values.of = "y";
		values.oi = itemIcon(item);
		if (animatedTextures.has(values.oi)) values.oc = "y";
		items.o = item;
		if (!this.showNumber) return;
		const durability = durabilityOf(item);
		if (durability) {
			if (isCreative(player)) return;
			const viewer = moduleManager.modules.get("Durability Viewer");
			values.ot = viewer instanceof DurabilityViewerModule ? viewer.number(item) || "" : `§f${durability.left}`;
		} else if (item.amount > 1) values.ot = `§f${item.amount}`;
	}
}

const durabilityViewer = new DurabilityViewerModule();
const offhandSlot = new OffhandSlotModule();

const hotbarHud = {
	sent: new Map(),
	pending: new Map(),
	poses: new Map(),

	dirty: false,
	clearing: false,

	refreshAll() {
		this.dirty = true;
		this.clearing = true;
	},

	update(player) {
		this.turnedAt(player);
		const values = {};
		const items = {};
		const equippable = player.getComponent("equippable");
		if (equippable) {
			if (durabilityViewer.isEnabled) durabilityViewer.fill(player, equippable, values, items);
			if (offhandSlot.isEnabled) offhandSlot.fill(player, equippable, values, items);
		}
		for (const [cell, item] of Object.entries(items)) {
			if (isEnchanted(item)) values[`${cell}x`] = "y";
		}
		const title = buildBlock(dvPrefix, dvFields, values);
		const last = this.sent.get(player.id);
		if (last === title) return;
		if (last === undefined && Object.values(values).every((v) => !v)) {
			this.sent.set(player.id, title);
			return;
		}
		this.sent.set(player.id, title);
		sendHud(player, "durability", title);
		if (system.currentTick - this.turnedAt(player) > idleTicks) this.pending.set(player.id, title);
		else this.pending.delete(player.id);
	},

	turnedAt(player) {
		const rotation = player.getRotation();
		const pose = `${rotation.x.toFixed(1)},${rotation.y.toFixed(1)}`;
		const last = this.poses.get(player.id);
		if (!last || last.pose !== pose) this.poses.set(player.id, { pose, tick: system.currentTick });
		return this.poses.get(player.id).tick;
	},

	resendPending(player) {
		const title = this.pending.get(player.id);
		if (!title || this.turnedAt(player) !== system.currentTick) return;
		this.pending.delete(player.id);
		if (this.sent.get(player.id) === title) sendHud(player, "durability", title);
	},
};

system.runInterval(() => {
	if (hotbarHud.pending.size) {
		for (const player of world.getAllPlayers()) {
			try {
				if (hotbarHud.pending.has(player.id)) hotbarHud.resendPending(player);
			} catch (e) {}
		}
	}
	const active = durabilityViewer.isEnabled || offhandSlot.isEnabled;
	if (!active && !hotbarHud.clearing) return;
	if (system.currentTick % updateEvery !== 0 && !hotbarHud.dirty) return;
	hotbarHud.dirty = false;
	if (!active) hotbarHud.clearing = false;
	for (const player of world.getAllPlayers()) {
		try {
			hotbarHud.update(player);
		} catch (e) {}
	}
}, 1);

onHudReset((player) => hotbarHud.sent.delete(player.id));
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
	hotbarHud.sent.delete(playerId);
	hotbarHud.pending.delete(playerId);
	hotbarHud.poses.delete(playerId);
});
world.afterEvents.playerHotbarSelectedSlotChange.subscribe(() => (hotbarHud.dirty = true));

moduleManager.registerModule(durabilityViewer);
moduleManager.registerModule(offhandSlot);
