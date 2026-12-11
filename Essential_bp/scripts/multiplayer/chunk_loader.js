import { CommandPermissionLevel, GameMode, ItemStack, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const loaderId = "es:chunk_loader";
const outlineId = "es:chunk_outline";
const activeState = "es:active";
const listKey = "es:chunk_loaders";

const chunkOf = (location) => ({ x: Math.floor(location.x) >> 4, z: Math.floor(location.z) >> 4 });
const areaSizes = [1, 2, 3, 5];

/** The chunks a loader keeps loaded: 1x1, 2x2 (towards the side the block is on), 3x3 or 5x5 around it. */
function chunkRange(entry) {
	const chunk = chunkOf(entry);
	const size = entry.size ?? 1;
	const span = (center, local) => {
		if (size === 2) return local < 8 ? [center - 1, center] : [center, center + 1];
		const reach = Math.floor(size / 2);
		return [center - reach, center + reach];
	};
	const [minX, maxX] = span(chunk.x, Math.floor(entry.x) & 15);
	const [minZ, maxZ] = span(chunk.z, Math.floor(entry.z) & 15);
	return { minX, maxX, minZ, maxZ };
}
const areaName = (entry) => `es_cl_${entry.x}_${entry.y}_${entry.z}`.replace(/-/g, "m");
const dimensionName = (id) => ({ "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" })[id] ?? id;

class ChunkLoaderModule extends Module {
	constructor() {
		super(
			"Chunk Loaders",
			"A craftable block that keeps its chunk loaded.",
			"Place a Chunk Loader to keep its chunk (or up to 5x5 chunks, see Loaded Area) loaded, so farms keep running while you are away. Use it to show or hide the borders of the loaded chunks. Break it to stop. Use /es:chunkloaders to see all of them.",
			false,
			"textures/blocks/chunk_loader/chunk_loader_top",
		);
		this.settings = {
			maxPerPlayer: {
				type: "slider",
				label: "Max Loaders per Player",
				min: 1,
				max: 64,
				step: 1,
				tooltip: "How many Chunk Loaders one player can place.",
			},
			areaSize: {
				type: "dropdown",
				label: "Loaded Area",
				options: ["1 chunk", "2x2 chunks (4)", "3x3 chunks (9)", "5x5 chunks (25)"],
				tooltip: "How many chunks a new Chunk Loader keeps loaded around itself. Already placed loaders keep their size.",
			},
		};
		this.isEnabled = true;
		this.maxPerPlayer = 3;
		this.areaSize = 0;

		world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) => {
			if (block.typeId !== loaderId) return;
			try {
				this.place(player, block);
			} catch (e) {
				console.warn(`[Chunk Loaders] ${e}`);
			}
		});
		world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation }) => {
			if (brokenBlockPermutation.type.id === loaderId) this.remove(block.dimension.id, block.location);
		});
		world.afterEvents.blockExplode.subscribe(({ block, explodedBlockPermutation }) => {
			if (explodedBlockPermutation.type.id === loaderId) this.remove(block.dimension.id, block.location);
		});
	}

	onLoad() {
		system.runTimeout(() => {
			for (const entry of this.list()) this.addArea(entry);
		}, 40);
	}

	onUnload() {
		for (const entry of this.list()) this.removeArea(entry);
	}

	tick() {
		if (system.currentTick % 40 !== 0) return;
		for (const entry of this.list()) {
			try {
				const block = world.getDimension(entry.dimension).getBlock(entry);
				if (block && block.typeId !== loaderId) this.remove(entry.dimension, entry);
			} catch (e) { }
		}
	}

	list() {
		try {
			const raw = world.getDynamicProperty(listKey);
			return typeof raw === "string" ? JSON.parse(raw) : [];
		} catch (e) {
			return [];
		}
	}

	save(list) {
		world.setDynamicProperty(listKey, JSON.stringify(list));
	}

	areaOptions(entry) {
		const { minX, maxX, minZ, maxZ } = chunkRange(entry);
		const dimension = world.getDimension(entry.dimension);
		const { min, max } = dimension.heightRange;
		return { dimension, from: { x: minX * 16, y: min, z: minZ * 16 }, to: { x: maxX * 16 + 15, y: max - 1, z: maxZ * 16 + 15 } };
	}

	/** Keeps the chunk loaded with the Script API ticking area manager. */
	addArea(entry) {
		const manager = world.tickingAreaManager;
		const id = areaName(entry);
		try {
			if (manager.hasTickingArea(id)) return true;
			const options = this.areaOptions(entry);
			if (!manager.hasCapacity(options)) return false;
			manager.createTickingArea(id, options).catch((e) => console.warn(`[Chunk Loaders] Could not load the chunk of ${id}: ${e}`));
			return true;
		} catch (e) {
			console.warn(`[Chunk Loaders] ${e}`);
			return false;
		}
	}

	removeArea(entry) {
		try {
			const manager = world.tickingAreaManager;
			const id = areaName(entry);
			if (manager.hasTickingArea(id)) manager.removeTickingArea(id);
		} catch (e) { }
	}

	place(player, block) {
		const fail = (message) => {
			block.setType("minecraft:air");
			if (player.getGameMode() !== GameMode.Creative) {
				const rest = player.getComponent("inventory")?.container?.addItem(new ItemStack(loaderId, 1));
				if (rest) player.dimension.spawnItem(rest, player.location);
			}
			CTsAPI.utils.actionBar(player, message);
		};
		if (!this.isEnabled) return fail("§cThe Chunk Loaders module is currently disabled.");
		const list = this.list();
		const entry = { dimension: block.dimension.id, x: block.location.x, y: block.location.y, z: block.location.z, owner: player.id, ownerName: player.name, size: areaSizes[this.areaSize] ?? 1 };
		const chunk = chunkOf(entry);
		if (list.some((other) => other.dimension === entry.dimension && chunkOf(other).x === chunk.x && chunkOf(other).z === chunk.z)) {
			return fail("§cThis chunk already has a Chunk Loader.");
		}
		if (list.filter((other) => other.owner === player.id).length >= this.maxPerPlayer) {
			return fail(`§cYou already have ${this.maxPerPlayer} Chunk ${this.maxPerPlayer === 1 ? "Loader" : "Loaders"}. §7Break one first.`);
		}
		if (!this.addArea(entry)) {
			const manager = world.tickingAreaManager;
			return fail(`§cNo more chunks can be kept loaded §7(${manager.chunkCount}/${manager.maxChunkCount} in use). §cBreak another Chunk Loader first.`);
		}
		list.push(entry);
		this.save(list);
		CTsAPI.utils.playSound(player, "beacon.activate", { volume: 0.6, pitch: 1.4 }, block);
		CTsAPI.utils.actionBar(player, `§aChunk loaded. §7It stays loaded while this block is here.`);
	}

	entryAt(dimensionId, location) {
		return this.list().find((entry) => entry.dimension === dimensionId && entry.x === location.x && entry.y === location.y && entry.z === location.z);
	}

	/** One outline per loaded chunk, all at the height of the loader. */
	outlineCenters(entry) {
		const { minX, maxX, minZ, maxZ } = chunkRange(entry);
		const centers = [];
		for (let x = minX; x <= maxX; x++) {
			for (let z = minZ; z <= maxZ; z++) centers.push({ x: x * 16 + 8, y: entry.y, z: z * 16 + 8 });
		}
		return centers;
	}

	removeOutline(dimension, entry) {
		for (const center of this.outlineCenters(entry)) {
			for (const entity of dimension.getEntities({ type: outlineId, location: center, maxDistance: 2 })) entity.remove();
		}
	}

	toggleOutline(player, block) {
		const active = block.permutation.getState(activeState) === true;
		const entry = this.entryAt(block.dimension.id, block.location) ?? { dimension: block.dimension.id, ...block.location, size: 1 };
		this.removeOutline(block.dimension, entry);
		block.setPermutation(block.permutation.withState(activeState, !active));
		if (active) {
			CTsAPI.utils.playSound(player, "random.click", { volume: 0.6, pitch: 0.8 }, block);
			return CTsAPI.utils.actionBar(player, "§7Chunk border hidden.");
		}
		const centers = this.outlineCenters(entry);
		for (const center of centers) block.dimension.spawnEntity(outlineId, center).setRotation({ x: 0, y: 0 });
		CTsAPI.utils.playSound(player, "random.click", { volume: 0.6, pitch: 1.4 }, block);
		CTsAPI.utils.actionBar(player, `§bShowing the ${centers.length === 1 ? "loaded chunk" : `${centers.length} loaded chunks`}. §7Use the Chunk Loader again to hide ${centers.length === 1 ? "it" : "them"}.`);
	}

	remove(dimensionId, location) {
		try {
			this.removeOutline(world.getDimension(dimensionId), this.entryAt(dimensionId, location) ?? { dimension: dimensionId, ...location, size: 1 });
		} catch (e) { }
		const list = this.list();
		const index = list.findIndex((entry) => entry.dimension === dimensionId && entry.x === location.x && entry.y === location.y && entry.z === location.z);
		if (index < 0) return;
		const [entry] = list.splice(index, 1);
		this.removeArea(entry);
		this.save(list);
	}

	describe() {
		const list = this.list();
		if (!list.length) return ["§7There are no Chunk Loaders in this world."];
		return [`§eChunk Loaders §7(${list.length})`, ...list.map((entry) => `§8- §f${entry.x} ${entry.y} ${entry.z} §7in ${dimensionName(entry.dimension)} §8(${entry.size ?? 1}x${entry.size ?? 1}, ${entry.ownerName ?? "Unknown"})`)];
	}
}

const chunkLoaderModule = new ChunkLoaderModule();
moduleManager.registerModule(chunkLoaderModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry, blockComponentRegistry }) => {
	blockComponentRegistry.registerCustomComponent("es:chunk_loader", {
		onPlayerInteract: ({ block, player }) => {
			if (!player) return;
			try {
				chunkLoaderModule.toggleOutline(player, block);
			} catch (e) {
				console.warn(`[Chunk Loaders] ${e}`);
			}
		},
	});
	customCommandRegistry.registerCommand(
		{
			name: "es:chunkloaders",
			description: "Lists all Chunk Loaders in the world.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			system.run(() => {
				const lines = chunkLoaderModule.describe();
				if (player?.typeId === "minecraft:player") player.sendMessage(lines.join("\n"));
				else console.warn(lines.join("\n").replace(/§./g, ""));
			});
		},
	);
});

