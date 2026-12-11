import { EquipmentSlot, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const slots = [
	{ slot: EquipmentSlot.Mainhand, name: "hand" },
	{ slot: EquipmentSlot.Offhand, name: "offhand" },
	{ slot: EquipmentSlot.Head, name: "head" },
	{ slot: EquipmentSlot.Chest, name: "chest" },
	{ slot: EquipmentSlot.Legs, name: "legs" },
	{ slot: EquipmentSlot.Feet, name: "feet" },
];

function itemName(item) {
	if (item.nameTag) return item.nameTag.replace(/§./g, "");
	return item.typeId
		.slice(item.typeId.indexOf(":") + 1)
		.split("_")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

class DurabilityWarningModule extends Module {
	constructor() {
		super(
			"Durability Warning",
			"Warns you before your tools and armor break.",
			"Shows a warning and plays a sound when a held tool or a worn armor piece is almost broken, and a second one when only a few uses are left.",
			false,
			"textures/items/diamond_pickaxe",
		);
		this.settings = {
			threshold: {
				type: "slider",
				label: "Warn At (%%% durability left)",
				min: 1,
				max: 25,
				step: 1,
				tooltip: "The first warning shows when this much durability is left.",
			},
			playSound: {
				type: "toggle",
				label: "Play Sound",
				tooltip: "Plays a sound with the warning.",
			},
		};
		this.isEnabled = true;
		this.threshold = 5;
		this.playSound = true;
		this.stages = new Map();

		world.afterEvents.playerLeave.subscribe(({ playerId }) => {
			for (const key of [...this.stages.keys()]) if (key.startsWith(playerId)) this.stages.delete(key);
		});
	}

	tick() {
		if (system.currentTick % 10 !== 0) return;
		for (const player of world.getAllPlayers()) {
			try {
				this.check(player);
			} catch (e) { }
		}
	}

	check(player) {
		const equippable = player.getComponent("equippable");
		if (!equippable) return;
		for (const { slot, name } of slots) {
			const key = `${player.id}|${name}`;
			const item = equippable.getEquipment(slot);
			const durability = item?.getComponent("minecraft:durability");
			if (!durability || durability.maxDurability <= 1) {
				this.stages.delete(key);
				continue;
			}
			const left = durability.maxDurability - durability.damage;
			const warnAt = Math.max(4, Math.ceil((durability.maxDurability * this.threshold) / 100));
			const stage = left <= 3 ? 2 : left <= warnAt ? 1 : 0;
			const last = this.stages.get(key);
			const id = `${item.typeId}|${stage}`;
			if (stage === 0) {
				this.stages.set(key, `${item.typeId}|0`);
				continue;
			}
			if (last === id || (last?.startsWith(`${item.typeId}|`) && Number(last.split("|")[1]) > stage)) continue;
			this.stages.set(key, id);
			const uses = `${left} ${left === 1 ? "use" : "uses"} left`;
			if (stage === 2) CTsAPI.utils.actionBar(player, `§4⚠ §c${itemName(item)} §4is about to break! §7(${uses})`);
			else CTsAPI.utils.actionBar(player, `§6⚠ §e${itemName(item)} §6is almost broken §7(${uses})`);
			if (this.playSound) CTsAPI.utils.playSound(player, "note.bass", { volume: 2, pitch: stage === 2 ? 0.5 : 0.8 });
		}
	}
}

moduleManager.registerModule(new DurabilityWarningModule());
