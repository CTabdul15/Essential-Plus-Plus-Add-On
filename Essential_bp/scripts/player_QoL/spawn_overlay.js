import { CommandPermissionLevel, EquipmentSlot, Player, system, TextPrimitive, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const enabledKey = "es:spawnOverlay";
const lightSources = new Set(["minecraft:torch", "minecraft:soul_torch", "minecraft:redstone_torch", "minecraft:copper_torch", "minecraft:lantern", "minecraft:soul_lantern", "minecraft:copper_lantern"]);
const passable = new Set(["minecraft:air", "minecraft:wildflowers", "minecraft:short_grass", "minecraft:fern", "minecraft:dead_bush", "minecraft:short_dry_grass", "minecraft:leaf_litter"]);
const noSpawnFloor = ["glass", "leaves", "slab", "stairs", "fence", "wall", "pane", "bars", "carpet", "door", "button", "pressure_plate", "sign", "torch", "rail", "lantern", "chest", "barrier", "bed", "cake", "pot", "campfire", "hopper", "cauldron", "anvil", "scaffolding", "snow_layer", "kelp", "coral", "sapling", "flower", "grass", "web", "vine", "ladder", "lever", "farmland", "path", "piston", "honey_block", "slime", "magma", "ice", "beacon", "conduit", "chain", "candle", "head", "skull", "shelf", "bell", "dripleaf", "lily", "azalea", "mushroom", "portal", "end_rod", "lightning_rod", "amethyst_cluster", "bud", "pointed_dripstone", "sculk_sensor", "sculk_shrieker", "table", "lectern", "grindstone", "stonecutter", "composter", "brewing_stand"];

function canSpawnOn(block) {
	if (!block || block.isAir || block.isLiquid || passable.has(block.typeId)) return false;
	const id = block.typeId;
	if (id.includes("slab") && !id.includes("double")) {
		try {
			return block.permutation.getState("minecraft:vertical_half") === "top";
		} catch (e) {
			return false;
		}
	}
	return !noSpawnFloor.some((part) => id.includes(part));
}

class SpawnOverlayModule extends Module {
	constructor() {
		super(
			"Spawn Overlay",
			"Shows the light level on blocks around you, red where mobs can spawn.",
			"Hold a torch or lantern, or use /es:overlay, to see the light level of the blocks around you. Red numbers are spots where hostile mobs can spawn: light them up to make your base safe.",
			true,
			"textures/blocks/torch_on",
		);
		this.settings = {
			radius: {
				type: "slider",
				label: "Radius (blocks)",
				min: 4,
				max: 16,
				step: 1,
				tooltip: "How far around you light levels are shown.",
			},
			showWhileHoldingLight: {
				type: "toggle",
				label: "Show While Holding a Torch",
				tooltip: "Shows the overlay while you hold a torch or lantern, even without /es:overlay.",
			},
			maxMarks: {
				type: "slider",
				label: "Maximum Numbers",
				min: 50,
				max: 600,
				step: 25,
				tooltip: "The most numbers shown to one player (the closest ones are shown first).",
			},
			updateInterval: {
				type: "slider",
				label: "Update Interval (ticks)",
				min: 1,
				max: 100,
				step: 5,
				tooltip: "How often the overlay is updated. Lower values are more responsive but may cause lag.",
			},
		};
		this.updateInterval = 20;
		this.isEnabled = false;
		this.radius = 8;
		this.showWhileHoldingLight = false;
		this.maxMarks = 300;
		this.overlays = new Map();

		world.afterEvents.playerLeave.subscribe(({ playerId }) => this.clearOverlay(playerId));
	}

	onUnload() {
		for (const playerId of [...this.overlays.keys()]) this.clearOverlay(playerId);
	}

	wantsOverlay(player) {
		if (player.getDynamicProperty(enabledKey) === true) return true;
		if (!this.showWhileHoldingLight) return false;
		try {
			const equippable = player.getComponent("equippable");
			return lightSources.has(equippable?.getEquipment(EquipmentSlot.Mainhand)?.typeId) || lightSources.has(equippable?.getEquipment(EquipmentSlot.Offhand)?.typeId);
		} catch (e) {
			return false;
		}
	}

	tick() {
		if (system.currentTick % this.updateInterval !== 0) return;
		for (const player of world.getAllPlayers()) {
			const overlay = this.overlays.get(player.id);
			if (!this.wantsOverlay(player)) {
				if (overlay) this.clearOverlay(player.id);
				continue;
			}
			if (overlay?.scanning) continue;
			if (overlay && system.currentTick - overlay.lastScan < this.updateInterval*2) continue;
			this.scan(player);
		}
	}

	scan(player) {
		let overlay = this.overlays.get(player.id);
		if (!overlay) {
			overlay = { marks: new Map(), scanning: false, lastScan: 0, dimensionId: player.dimension.id };
			this.overlays.set(player.id, overlay);
		}
		if (overlay.dimensionId !== player.dimension.id) {
			this.removeMarks(overlay, [...overlay.marks.keys()]);
			overlay.dimensionId = player.dimension.id;
		}
		overlay.scanning = true;
		const module = this;
		system.runJob(
			(function* () {
				try {
					const spots = [];
					yield* module.findSpots(player, spots);
					if (player.isValid && !overlay.cleared) module.applyMarks(player, overlay, spots);
				} catch (e) {
					console.warn(`[Spawn Overlay] ${e}`);
				} finally {
					overlay.scanning = false;
					overlay.lastScan = system.currentTick;
				}
			})(),
		);
	}
	/**
	 * 
	 * @param {Player} player 
	 * @param {*} spots 
	 */
	*findSpots(player, spots) {
		const dimension = player.dimension;
		const center = { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) };
		const minY = Math.max(dimension.heightRange.min + 1, center.y - 8);
		const maxY = Math.min(dimension.heightRange.max - 2, center.y + 5);
		const radius = this.radius;
		for (let dx = -radius; dx <= radius; dx++) {
			for (let dz = -radius; dz <= radius; dz++) {
				if (dx * dx + dz * dz > radius * radius) continue;
				const x = center.x + dx;
				const z = center.z + dz;
				let above;
				let here;
				try {
					above = dimension.getBlock({ x, y: maxY + 1, z });
					here = dimension.getBlock({ x, y: maxY, z });
				} catch (e) {
					continue;
				}
				for (let y = maxY; y >= minY; y--) {
					let below;
					try {
						below = dimension.getBlock({ x, y: y - 1, z });
					} catch (e) {
						break;
					}
					if (here && above && below && passable.has(here.typeId) && passable.has(above.typeId) && !below.isAir && !below.isLiquid && !passable.has(below.typeId)) {
						try {
							const light = dimension.getLightLevel({ x, y, z });
							const spawnable = light === 0 && canSpawnOn(below);
							spots.push({ x, y, z, text: `${spawnable ? "§c" : "§e"}${light}`, d: dx * dx + dz * dz + (y - center.y) * (y - center.y) });
						} catch (e) { }
					}
					above = here;
					here = below;
				}
				yield;
			}
		}
	}

	applyMarks(player, overlay, spots) {
		if (this.overlays.get(player.id) !== overlay) return;
		spots.sort((a, b) => a.d - b.d);
		const wanted = new Map(spots.slice(0, this.maxMarks).map((spot) => [`${spot.x},${spot.y},${spot.z}`, spot]));
		this.removeMarks(
			overlay,
			[...overlay.marks.keys()].filter((key) => !wanted.has(key)),
		);
		const manager = world.primitiveShapesManager;
		let count = manager.getShapes().length;
		for (const [key, spot] of wanted) {
			const existing = overlay.marks.get(key);
			if (existing) {
				if (existing.text !== spot.text) {
					try {
						existing.setText(spot.text);
					} catch (e) { }
				}
				continue;
			}
			if (count >= manager.maxShapes) break;
			try {
				const mark = new TextPrimitive({ x: spot.x + 0.5, y: spot.y + 0.02, z: spot.z + 0.5 }, spot.text);
				mark.visibleTo = [player];
				mark.depthTest = true;
				mark.scale = 0.7;
				mark.useRotation = true;
				mark.rotation = { x: 90, y: 0, z: 0 };
				mark.backgroundColorOverride = { red: 0, green: 0, blue: 0, alpha: 0 };
				mark.maximumRenderDistance = this.radius + 8;
				manager.addText(mark, player.dimension);
				overlay.marks.set(key, mark);
				count++;
			} catch (e) {
				break;
			}
		}
	}

	removeMarks(overlay, keys) {
		for (const key of keys) {
			try {
				overlay.marks.get(key)?.remove();
			} catch (e) { }
			overlay.marks.delete(key);
		}
	}

	clearOverlay(playerId) {
		const overlay = this.overlays.get(playerId);
		if (!overlay) return;
		overlay.cleared = true;
		this.removeMarks(overlay, [...overlay.marks.keys()]);
		this.overlays.delete(playerId);
	}
}

const spawnOverlayModule = new SpawnOverlayModule();
moduleManager.registerModule(spawnOverlayModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:overlay",
			description: "Shows or hides the light level overlay around you.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!spawnOverlayModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Spawn Overlay module is currently disabled.");
				const on = player.getDynamicProperty(enabledKey) !== true;
				player.setDynamicProperty(enabledKey, on);
				if (!on) spawnOverlayModule.clearOverlay(player.id);
				CTsAPI.msg.sendInfoMessage(player, on ? "§7Light level overlay §aon§7: red numbers show where mobs can spawn." : "§7Light level overlay §coff§7.");
			});
		},
	);
});
