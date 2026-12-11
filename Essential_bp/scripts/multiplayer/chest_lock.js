import { CommandPermissionLevel, GameMode, ItemStack, PlayerPermissionLevel, system, world } from "@minecraft/server";
import { MessageFormData, ModalFormData } from "@minecraft/server-ui";
import { Module, moduleManager } from "../mainCore.js";

const keyPrefix = "es:lock:";
const padlockId = "es:padlock";
const facingVectors = [
	{ x: 0, y: -1, z: 0 },
	{ x: 0, y: 1, z: 0 },
	{ x: 0, y: 0, z: -1 },
	{ x: 0, y: 0, z: 1 },
	{ x: -1, y: 0, z: 0 },
	{ x: 1, y: 0, z: 0 },
];
const containerNames = new Set(["chest", "trapped_chest", "barrel", "furnace", "blast_furnace", "smoker", "hopper", "dropper", "dispenser", "brewing_stand", "crafter"]);
const chestNames = new Set(["minecraft:chest", "minecraft:trapped_chest"]);
const horizontal = [
	{ x: 1, y: 0, z: 0 },
	{ x: -1, y: 0, z: 0 },
	{ x: 0, y: 0, z: 1 },
	{ x: 0, y: 0, z: -1 },
];

const isDoorLike = (typeId) => /(_door|_trapdoor|_fence_gate)$/.test(typeId) || typeId === "minecraft:fence_gate" || typeId === "minecraft:trapdoor" || typeId === "minecraft:wooden_door";
const isDoor = (typeId) => /_door$/.test(typeId) || typeId === "minecraft:wooden_door";

function prettyName(typeId) {
	return typeId
		.slice(typeId.indexOf(":") + 1)
		.split("_")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

const isOperator = (player) => player.playerPermissionLevel === PlayerPermissionLevel.Operator;

class ChestLockModule extends Module {
	constructor() {
		super(
			"Chest Locking",
			"Lock chests, containers and doors with a Padlock so only you and trusted players can use them.",
			"Craft a Padlock and use it on a chest, container, door or gate to lock it, use it again to unlock it. Sneak and use it on your locked block (or use /es:lock) to choose trusted players. Nobody else can open, break, empty with a hopper or blow up a locked block.",
			false,
			"textures/items/padlock/padlock",
		);
		this.settings = {
			autoLock: {
				type: "toggle",
				label: "Lock When Placed",
				tooltip: "Containers are locked to the player who places them, without needing a Padlock.",
			},
			lockDoors: {
				type: "toggle",
				label: "Doors and Gates",
				tooltip: "Doors, trapdoors and fence gates can be locked too (they are never locked automatically).",
			},
			adminBypass: {
				type: "toggle",
				label: "Operators Bypass Locks",
				tooltip: "Operators can open, break and manage every locked block.",
			},
		};
		this.isEnabled = false;
		this.autoLock = false;
		this.lockDoors = true;
		this.adminBypass = true;
		this.interactPriority = 1000;
		this.breakPriority = 1000;
		this.warned = new Map();

		world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) => {
			if (!this.isEnabled) return;
			try {
				this.onPlaced(player, block);
			} catch (e) {
				console.warn(`[Chest Locking] ${e}`);
			}
		});
		world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation }) => {
			const typeId = brokenBlockPermutation.type.id;
			if (!this.isLockable(typeId, true)) return;
			const { x, y, z } = block.location;
			world.setDynamicProperty(this.key(block.dimension, { x, y, z }), undefined);
			if (isDoor(typeId) && brokenBlockPermutation.getState("upper_block_bit") === true) world.setDynamicProperty(this.key(block.dimension, { x, y: y - 1, z }), undefined);
		});
		world.afterEvents.pistonActivate.subscribe((event) => {
			if (!this.isEnabled) return;
			try {
				this.onPiston(event);
			} catch (e) {
				console.warn(`[Chest Locking] ${e}`);
			}
		});
		world.beforeEvents.explosion.subscribe((event) => {
			if (!this.isEnabled) return;
			const blocks = event.getImpactedBlocks();
			const kept = blocks.filter((block) => !this.lockOf(block));
			if (kept.length !== blocks.length) event.setImpactedBlocks(kept);
		});
	}

	key(dimension, location) {
		return `${keyPrefix}${dimension.id}|${location.x},${location.y},${location.z}`;
	}

	isLockable(typeId, anyDoor = false) {
		if (!typeId?.startsWith("minecraft:")) return false;
		const name = typeId.slice(10);
		if (containerNames.has(name) || name.endsWith("shulker_box")) return true;
		return (anyDoor || this.lockDoors) && isDoorLike(typeId);
	}

	/** The block that holds the lock (the lower half of a door). */
	anchor(block) {
		if (block && isDoor(block.typeId)) {
			try {
				const below = block.below();
				if (below?.typeId === block.typeId) return below;
			} catch (e) { }
		}
		return block;
	}

	read(block) {
		if (!block) return undefined;
		try {
			const raw = world.getDynamicProperty(this.key(block.dimension, block.location));
			return typeof raw === "string" ? JSON.parse(raw) : undefined;
		} catch (e) {
			return undefined;
		}
	}

	write(block, lock) {
		world.setDynamicProperty(this.key(block.dimension, block.location), lock ? JSON.stringify(lock) : undefined);
	}

	/** The lock of a block, also through the other half of a double chest. */
	lockOf(block) {
		if (!block || !this.isLockable(block.typeId, true)) return undefined;
		const anchor = this.anchor(block);
		const own = this.read(anchor);
		if (own) return { block: anchor, lock: own };
		if (!chestNames.has(block.typeId)) return undefined;
		for (const offset of horizontal) {
			let other;
			try {
				other = block.offset(offset);
			} catch (e) {
				continue;
			}
			if (other?.typeId !== block.typeId) continue;
			const lock = this.read(other);
			if (lock) return { block: other, lock };
		}
		return undefined;
	}

	allowed(player, lock) {
		if (!lock) return true;
		if (lock.o === player.id || lock.t?.[player.id]) return true;
		return this.adminBypass && isOperator(player);
	}

	/** True when the player may use or break this block. */
	canAccess(player, block) {
		if (!this.isEnabled) return true;
		return this.allowed(player, this.lockOf(block)?.lock);
	}

	deny(player, lock, action) {
		const last = this.warned.get(player.id) ?? 0;
		if (system.currentTick - last < 10) return;
		this.warned.set(player.id, system.currentTick);
		system.run(() => {
			CTsAPI.utils.actionBar(player, `§cLocked by §f${lock.n ?? "another player"}§c. §7You can't ${action} it.`);
			CTsAPI.utils.playSound(player, "random.door_close", { volume: 0.6, pitch: 1.4 });
		});
	}

	onPlayerInteract(event) {
		const { player, block, itemStack, isFirstEvent } = event;
		if (itemStack?.typeId === padlockId && block && this.isLockable(this.anchor(block).typeId)) {
			event.cancel = true;
			if (isFirstEvent === false) return;
			system.run(() => this.usePadlock(player, block).catch((e) => console.warn(`[Chest Locking] ${e}`)));
			return;
		}
		const found = this.lockOf(block);
		if (!found || this.allowed(player, found.lock)) return;
		event.cancel = true;
		this.deny(player, found.lock, "open");
	}

	onPlayerBreak(event) {
		const { player, block } = event;
		const found = this.lockOf(block);
		if (!found || this.allowed(player, found.lock)) return;
		event.cancel = true;
		this.deny(player, found.lock, "break");
	}

	tick() {
		if (system.currentTick % 20 === 0) this.protectFromHoppers();
	}

	/** Breaks hopper minecarts under locked containers, they would pull the items out. */
	protectFromHoppers() {
		const loaded = new Set(world.getAllPlayers().map((player) => player.dimension.id));
		for (const id of world.getDynamicPropertyIds()) {
			if (!id.startsWith(keyPrefix)) continue;
			const [dimensionId, coords] = id.slice(keyPrefix.length).split("|");
			if (!loaded.has(dimensionId)) continue;
			const [x, y, z] = coords.split(",").map(Number);
			try {
				const dimension = world.getDimension(dimensionId);
				for (const cart of dimension.getEntities({ type: "minecraft:hopper_minecart", location: { x: x + 0.5, y: y - 0.5, z: z + 0.5 }, maxDistance: 1.2 })) cart.kill();
			} catch (e) { }
		}
	}

	/** Removes a hopper that a piston moved under a locked container and puts anything it took back. Returns true when it did. */
	breakHopperUnder(dimension, location) {
		try {
			const block = dimension.getBlock(location);
			if (block?.typeId !== "minecraft:hopper") return false;
			const above = block.above();
			if (!this.lockOf(above)) return false;
			const hopper = block.getComponent("inventory")?.container;
			const target = above.getComponent("inventory")?.container;
			const center = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
			for (let k = 0; k < (hopper?.size ?? 0); k++) {
				const item = hopper.getItem(k);
				if (!item) continue;
				hopper.setItem(k, undefined);
				const rest = target ? target.addItem(item) : item;
				if (rest) dimension.spawnItem(rest, center);
			}
			block.setType("minecraft:air");
			dimension.spawnItem(new ItemStack("minecraft:hopper", 1), center);
			dimension.playSound("random.break", center, { volume: 0.8 });
			return true;
		} catch (e) {
			return false;
		}
	}

	/** Moves the lock along when a piston pushes or pulls a locked block. */
	onPiston({ block, isExpanding, piston }) {
		const facing = block.permutation.getState("facing_direction");
		const vector = facingVectors[facing];
		if (!vector) return;
		const moved = [];
		const attached = piston.getAttachedBlocksLocations();
		for (const location of attached) {
			const key = this.key(block.dimension, location);
			const raw = world.getDynamicProperty(key);
			if (typeof raw !== "string") continue;
			world.setDynamicProperty(key, undefined);
			moved.push({ location, raw });
		}
		const dimension = block.dimension;
		const sign = isExpanding ? 1 : -1;
		const shift = (location, step) => ({ x: location.x + vector.x * step, y: location.y + vector.y * step, z: location.z + vector.z * step });
		// Hoppers grab items the moment they land, so watch every tick until the move is done.
		const spots = [];
		for (const location of attached) {
			for (const step of [1, -1]) {
				const to = shift(location, step);
				spots.push(to, { x: to.x, y: to.y - 1, z: to.z });
			}
		}
		let ticks = 0;
		const watch = system.runInterval(() => {
			for (const spot of spots) this.breakHopperUnder(dimension, spot);
			if (++ticks >= 10) system.clearRun(watch);
		}, 1);
		system.runTimeout(() => {
			for (const { location, raw } of moved) {
				const target = [sign, -sign, 0]
					.map((step) => shift(location, step))
					.find((spot) => {
						try {
							return this.isLockable(dimension.getBlock(spot)?.typeId, true);
						} catch (e) {
							return false;
						}
					});
				world.setDynamicProperty(this.key(dimension, target ?? location), raw);
			}
		}, 4);
	}

	onPlaced(player, block) {
		const typeId = block.typeId;
		// A chest next to someone else's locked chest would join it and open their items.
		if (chestNames.has(typeId)) {
			for (const offset of horizontal) {
				const other = block.offset(offset);
				if (other?.typeId !== typeId) continue;
				const lock = this.read(other);
				if (lock && !this.allowed(player, lock)) return this.revert(player, block, typeId, lock, "place a chest next to it");
			}
		}
		// A hopper under a locked container would pull its items out.
		if (typeId === "minecraft:hopper") {
			const found = this.lockOf(block.above());
			if (found && !this.allowed(player, found.lock)) return this.revert(player, block, typeId, found.lock, "put a hopper under it");
		}
		if (!this.autoLock || isDoorLike(typeId) || !this.isLockable(typeId)) return;
		const partner = chestNames.has(typeId) ? horizontal.map((offset) => block.offset(offset)).find((other) => other?.typeId === typeId && this.read(other)) : undefined;
		if (partner) return;
		this.write(block, { o: player.id, n: player.name, t: {} });
		CTsAPI.utils.actionBar(player, `§7${prettyName(typeId)} locked to you. §8Use /es:lock to share or unlock it.`);
	}

	revert(player, block, typeId, lock, action) {
		block.setType("minecraft:air");
		if (player.getGameMode() !== GameMode.Creative) {
			const rest = player.getComponent("inventory")?.container?.addItem(new ItemStack(typeId, 1));
			if (rest) player.dimension.spawnItem(rest, player.location);
		}
		CTsAPI.utils.actionBar(player, `§cLocked by §f${lock.n ?? "another player"}§c. §7You can't ${action}.`);
	}

	async usePadlock(player, target) {
		const block = this.anchor(target);
		if (!block?.isValid) return;
		const name = prettyName(block.typeId);
		const found = this.lockOf(block);
		if (!found) {
			this.write(block, { o: player.id, n: player.name, t: {} });
			CTsAPI.utils.playSound(player, "random.door_close", { volume: 0.7, pitch: 1.3 }, block);
			return CTsAPI.utils.actionBar(player, `§a${name} locked. §8Use the Padlock again to unlock, sneak to share it.`);
		}
		const { lock } = found;
		if (lock.o !== player.id && !(this.adminBypass && isOperator(player))) return this.deny(player, lock, "unlock");
		if (player.isSneaking) return this.manage(player, block);
		this.write(found.block, undefined);
		CTsAPI.utils.playSound(player, "random.door_open", { volume: 0.7, pitch: 1.3 }, block);
		CTsAPI.utils.actionBar(player, `§e${name} unlocked.`);
	}

	async manage(player, target) {
		const hit = target ? undefined : player.getBlockFromViewDirection({ maxDistance: 6 });
		const block = this.anchor(target ?? hit?.block);
		if (!block || !this.isLockable(block.typeId)) {
			return CTsAPI.msg.sendErrorMessage(player, `§cLook at a container${this.lockDoors ? ", door or gate" : ""} to lock it.`);
		}
		const name = prettyName(block.typeId);
		const found = this.lockOf(block);
		if (!found) {
			const response = await new MessageFormData()
				.title(`Lock ${name}`)
				.body(`§7This ${name.toLowerCase()} is not locked.\n\nLock it so only you and the players you trust can use it?`)
				.button1("Lock it")
				.button2("Cancel")
				.show(player);
			if (response.canceled || response.selection !== 0 || !block.isValid) return;
			this.write(block, { o: player.id, n: player.name, t: {} });
			CTsAPI.utils.playSound(player, "random.door_close", { volume: 0.6, pitch: 1.2 }, block);
			return CTsAPI.utils.actionBar(player, `§a${name} locked. §7Use /es:lock again to trust players.`);
		}
		const { lock } = found;
		if (lock.o !== player.id && !(this.adminBypass && isOperator(player))) {
			return CTsAPI.msg.sendErrorMessage(player, `§cThis ${name.toLowerCase()} is locked by §f${lock.n ?? "another player"}§c.`);
		}
		const trusted = { ...(lock.t ?? {}) };
		const candidates = new Map(Object.entries(trusted));
		for (const other of world.getAllPlayers()) {
			if (other.id !== lock.o) candidates.set(other.id, other.name);
		}
		const list = [...candidates].sort((a, b) => a[1].localeCompare(b[1]));
		const form = new ModalFormData().title(`${name} Lock`).label(`§7Owner: §f${lock.n ?? "Unknown"}`).toggle("Locked", { defaultValue: true });
		if (list.length) form.label("§7Trusted players can open and break it:");
		else form.label("§7Nobody else is online to trust right now.");
		for (const [id, otherName] of list) form.toggle(otherName, { defaultValue: Boolean(trusted[id]) });
		const response = await form.show(player);
		if (response.canceled || !block.isValid) return;
		const values = response.formValues.filter((value) => typeof value === "boolean");
		if (!values[0]) {
			this.write(found.block, undefined);
			CTsAPI.utils.playSound(player, "random.door_open", { volume: 0.6, pitch: 1.2 }, block);
			return CTsAPI.utils.actionBar(player, `§e${name} unlocked. §7Everyone can use it now.`);
		}
		const next = {};
		list.forEach(([id, otherName], k) => {
			if (values[k + 1]) next[id] = otherName;
		});
		this.write(found.block, { ...lock, t: next });
		const count = Object.keys(next).length;
		CTsAPI.utils.actionBar(player, `§a${name} saved. §7${count ? `${count} trusted ${count === 1 ? "player" : "players"}.` : "Only the owner can use it."}`);
	}
}

const chestLockModule = new ChestLockModule();
moduleManager.registerModule(chestLockModule);

/** True when the player may use or break the block (always true while the module is off). */
export function canAccessBlock(player, block) {
	try {
		return chestLockModule.canAccess(player, block);
	} catch (e) {
		return true;
	}
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:lock",
			description: "Locks, unlocks or shares the container you are looking at.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!chestLockModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Chest Locking module is currently disabled.");
				chestLockModule.manage(player).catch((e) => console.warn(`[Chest Locking] ${e}`));
			});
		},
	);
});
