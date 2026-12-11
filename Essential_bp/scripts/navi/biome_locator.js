import { BiomeTypes, EquipmentSlot, system, world } from "@minecraft/server";
import { CustomForm, ObservableBoolean, ObservableString } from "@minecraft/server-ui";
import { Module, moduleManager } from "../mainCore.js";

const itemId = "es:biome_locator";
const lastKey = "es:lastBiome";
const targetKey = "es:biomeTarget";
const showEvery = 5;
const step = 16;
const maxRadius = 512;
const netherBiomes = new Set(["minecraft:hell", "minecraft:crimson_forest", "minecraft:warped_forest", "minecraft:soulsand_valley", "minecraft:basalt_deltas"]);
const endBiomes = new Set(["minecraft:the_end"]);
const names = {
	"minecraft:hell": "Nether Wastes",
	"minecraft:soulsand_valley": "Soul Sand Valley",
	"minecraft:the_end": "The End",
	"minecraft:mesa": "Badlands",
	"minecraft:mesa_plateau": "Badlands Plateau",
	"minecraft:mesa_plateau_stone": "Wooded Badlands",
	"minecraft:mesa_bryce": "Eroded Badlands",
	"minecraft:extreme_hills": "Windswept Hills",
	"minecraft:extreme_hills_plus_trees": "Windswept Forest",
	"minecraft:extreme_hills_mutated": "Windswept Gravelly Hills",
	"minecraft:roofed_forest": "Dark Forest",
	"minecraft:mega_taiga": "Old Growth Pine Taiga",
	"minecraft:redwood_taiga_mutated": "Old Growth Spruce Taiga",
	"minecraft:birch_forest_mutated": "Old Growth Birch Forest",
	"minecraft:ice_plains": "Snowy Plains",
	"minecraft:ice_plains_spikes": "Ice Spikes",
	"minecraft:cold_taiga": "Snowy Taiga",
	"minecraft:cold_beach": "Snowy Beach",
	"minecraft:stone_beach": "Stony Shore",
	"minecraft:mushroom_island": "Mushroom Fields",
	"minecraft:savanna_mutated": "Windswept Savanna",
	"minecraft:sunflower_plains": "Sunflower Plains",
	"minecraft:flower_forest": "Flower Forest",
	"minecraft:jungle_edge": "Sparse Jungle",
	"minecraft:legacy_frozen_ocean": "Frozen Ocean (Legacy)",
};

const nameOf = (id) => names[id] ?? (id.startsWith("minecraft:") ? CTsAPI.utils.formatIdToText(id) : `${CTsAPI.utils.formatIdToText(id)} §8(${id.split(":")[0]})`);

function direction(dx, dz) {
	const angle = (Math.atan2(dx, -dz) * 180) / Math.PI;
	const words = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
	return words[Math.round((((angle % 360) + 360) % 360) / 45) % 8];
}

function relative(player, dx, dz) {
	const yaw = player.getRotation().y;
	const toTarget = (Math.atan2(-dx, dz) * 180) / Math.PI;
	const angle = ((((toTarget - yaw + 180) % 360) + 360) % 360) - 180;
	const words = ["behind", "behind left", "left", "ahead left", "ahead", "ahead right", "right", "behind right", "behind"];
	return words[Math.round((angle + 180) / 45)];
}

function readTarget(player) {
	try {
		const raw = player.getDynamicProperty(targetKey);
		return typeof raw === "string" ? JSON.parse(raw) : undefined;
	} catch (e) {
		return undefined;
	}
}

function holding(player) {
	const equippable = player.getComponent("equippable");
	return equippable?.getEquipment(EquipmentSlot.Mainhand)?.typeId === itemId || equippable?.getEquipment(EquipmentSlot.Offhand)?.typeId === itemId;
}

function biomesFor(dimensionId) {
	const all = BiomeTypes.getAll().map((biome) => biome.id);
	const custom = (id) => !id.startsWith("minecraft:");
	const fits = (id) => custom(id) || (dimensionId === "minecraft:nether" ? netherBiomes.has(id) : dimensionId === "minecraft:the_end" ? endBiomes.has(id) : !netherBiomes.has(id) && !endBiomes.has(id));
	return all.filter(fits).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
}

class BiomeLocatorModule extends Module {
	constructor() {
		super(
			"Biome Locator",
			"A craftable compass that finds the closest biome you pick.",
			"Craft a Biome Locator (compass, maps and emeralds). Use it, search and pick a biome to find the closest one. While you hold it, it shows how far away the biome is and where to go. Sneak and use it to clear the target and search again.",
			false,
			"textures/items/es_tools/biome_locator",
		);
		this.settings = {};
		this.isEnabled = true;
		this.busy = new Set();
	}

	tick() {
		if (system.currentTick % showEvery !== 0) return;
		for (const player of world.getAllPlayers()) {
			try {
				if (holding(player) && !this.busy.has(player.id)) this.showHeld(player);
			} catch (e) {}
		}
	}

	showHeld(player) {
		const target = readTarget(player);
		if (!target) {
			let here = "";
			try {
				here = `§7Biome: §a${nameOf(player.dimension.getBiome(player.location).id)} `;
			} catch (e) {}
			return CTsAPI.utils.actionBar(player, `${here}§8(use to search)`);
		}
		const name = nameOf(target.biome);
		if (target.dimension !== player.dimension.id) return CTsAPI.utils.actionBar(player, `§a${name} §7is in another dimension. §8(sneak + use to clear)`);
		const dx = target.x - player.location.x;
		const dz = target.z - player.location.z;
		const distance = Math.round(Math.hypot(dx, dz));
		if (distance < step) return CTsAPI.utils.actionBar(player, `§aYou reached §f${name}§a! §8(sneak + use to clear)`);
		CTsAPI.utils.actionBar(player, `§a${name} §8» §f${distance} blocks §7${relative(player, dx, dz)} §8(${Math.floor(target.x)} ~ ${Math.floor(target.z)})`);
	}

	async use(player, item) {
		if (player.isSneaking) return this.clear(player);
		if (this.busy.has(player.id)) return;
		if (readTarget(player)) {
			CTsAPI.utils.actionBar(player, "§7Sneak and use the locator to clear the target first.");
			return CTsAPI.utils.playSound(player, "random.click", { pitch: 0.6 });
		}
		const cooldown = item?.getComponent("minecraft:cooldown");
		if (cooldown) {
			const remaining = cooldown.getCooldownTicksRemaining(player);
			if (remaining > 0 && remaining < cooldown.cooldownTicks - 2) return;
			if (remaining === 0) cooldown.startCooldown(player);
		}
		const biomes = biomesFor(player.dimension.id);
		if (!biomes.length) return;
		const target = await this.pick(player, biomes);
		if (!target || !player.isValid) return;
		player.setDynamicProperty(lastKey, target);
		this.search(player, target);
	}

	clear(player) {
		if (!readTarget(player)) return CTsAPI.utils.actionBar(player, "§7No target to clear. Use the locator to search.");
		player.setDynamicProperty(targetKey, undefined);
		CTsAPI.utils.actionBar(player, "§7Target cleared.");
		CTsAPI.utils.playSound(player, "random.click", { pitch: 1.2 });
	}

	async pick(player, biomes) {
		const last = String(player.getDynamicProperty(lastKey) ?? "");
		const ordered = biomes.includes(last) ? [last, ...biomes.filter((id) => id !== last)] : biomes;
		const query = new ObservableString("", { clientWritable: true });
		const empty = new ObservableBoolean(false);
		const entries = ordered.map((id) => ({ id, name: nameOf(id), visible: new ObservableBoolean(true) }));
		let picked;
		const form = new CustomForm(player, "Biome Locator");
		form.textField("Search", query, { description: "Type a biome name." });
		form.label("§7No biome matches.", { visible: empty });
		for (const entry of entries) {
			form.button(entry.id === last ? `${entry.name} §8(last)` : entry.name, () => {
				picked = entry.id;
				form.close();
			}, { visible: entry.visible });
		}
		form.closeButton();
		query.subscribe((text) => {
			const needle = String(text ?? "").trim().toLowerCase();
			let shown = 0;
			for (const entry of entries) {
				const match = !needle || entry.name.toLowerCase().includes(needle);
				entry.visible.setData(match);
				if (match) shown++;
			}
			empty.setData(shown === 0);
		});
		await form.show();
		return picked;
	}

	search(player, target) {
		const dimension = player.dimension;
		const origin = { ...player.location };
		if (typeof dimension.calculateClosestBiomeFromSeed === "function") {
			try {
				const found = dimension.calculateClosestBiomeFromSeed(origin, target);
				return this.report(player, target, origin, found, false);
			} catch (e) {}
		}
		this.busy.add(player.id);
		CTsAPI.utils.actionBar(player, `§7Searching for §a${nameOf(target)}§7...`);
		system.runJob(this.scan(player, dimension, origin, target));
	}

	*scan(player, dimension, origin, target) {
		const heights = [Math.floor(origin.y), 64];
		let best;
		let lastLoadedRing = 0;
		for (let radius = 0; radius <= maxRadius && !best; radius += step) {
			let loaded = false;
			for (let dx = -radius; dx <= radius; dx += step) {
				for (let dz = -radius; dz <= radius; dz += step) {
					if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
					for (const y of heights) {
						let biome;
						try {
							biome = dimension.getBiome({ x: origin.x + dx, y, z: origin.z + dz });
						} catch (e) {
							continue;
						}
						loaded = true;
						if (biome?.id !== target) continue;
						const distance = Math.hypot(dx, dz);
						if (!best || distance < best.distance) best = { x: origin.x + dx, y, z: origin.z + dz, distance };
						break;
					}
				}
				yield;
			}
			if (loaded) lastLoadedRing = radius;
			else if (radius > 0) break;
		}
		this.busy.delete(player.id);
		if (!player.isValid) return;
		this.report(player, target, origin, best, true, lastLoadedRing);
	}

	report(player, target, origin, found, scanned, searched = 0) {
		const name = nameOf(target);
		if (found) player.setDynamicProperty(targetKey, JSON.stringify({ biome: target, dimension: player.dimension.id, x: Math.floor(found.x), z: Math.floor(found.z) }));
		if (!found) {
			const where = scanned ? ` in the loaded area (about ${searched} blocks around you)` : "";
			player.sendMessage(`§8[§aBiome Locator§8] §7No §a${name} §7found${where}.`);
			return CTsAPI.utils.playSound(player, "random.click", { pitch: 0.6 });
		}
		const dx = found.x - origin.x;
		const dz = found.z - origin.z;
		const distance = Math.round(Math.hypot(dx, dz));
		const text = distance < step ? `§7You are in §a${name}§7.` : `§7Closest §a${name}§7: §f${Math.floor(found.x)} ~ ${Math.floor(found.z)} §7(${distance} blocks ${direction(dx, dz)})`;
		player.sendMessage(`§8[§aBiome Locator§8] ${text}`);
		CTsAPI.utils.actionBar(player, text);
		CTsAPI.utils.playSound(player, "ui.cartography_table.take_result", { volume: 0.8 });
	}
}

const biomeLocatorModule = new BiomeLocatorModule();
moduleManager.registerModule(biomeLocatorModule);

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
	itemComponentRegistry.registerCustomComponent(itemId, {
		onUse: ({ source, itemStack }) => {
			if (source?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!biomeLocatorModule.isEnabled) return CTsAPI.msg.sendErrorMessage(source, "§cThe Biome Locator module is currently disabled.");
				biomeLocatorModule.use(source, itemStack).catch((e) => console.warn(`[Biome Locator] ${e}`));
			});
		},
	});
});
