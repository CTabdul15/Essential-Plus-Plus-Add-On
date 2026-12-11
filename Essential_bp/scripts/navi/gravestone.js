import { world, system, EquipmentSlot, BlockPermutation, CommandPermissionLevel, StructureSaveMode } from "@minecraft/server";
import { MessageFormData, ActionFormData } from "@minecraft/server-ui";
import { Module, moduleManager } from "../mainCore.js";

const graveBlockId = "es:gravestone_block";
const storageTypeId = "es:gravestone_entity";
const beamTypeId = "es:beam";
const indexKey = "essential++:graves";
const recordPrefix = "essential++:grave:";
const legacyKey = "essential++:gravestones";
const clockKey = "essential++:grave_clock";
const keepInventoryKey = "essential++:grave_keep_inventory";
const equipmentSlots = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Offhand];
const replaceableBlocks = new Set([
    "minecraft:short_grass",
    "minecraft:tall_grass",
    "minecraft:fern",
    "minecraft:large_fern",
    "minecraft:dead_bush",
    "minecraft:snow_layer",
    "minecraft:vine",
    "minecraft:glow_lichen",
    "minecraft:seagrass",
    "minecraft:tall_seagrass",
    "minecraft:short_dry_grass",
    "minecraft:tall_dry_grass",
    "minecraft:fire",
    "minecraft:soul_fire",
    "minecraft:leaf_litter",
]);

class GravestoneModule extends Module {
    constructor() {
        super(
            "Gravestone",
            "Stores your items in a gravestone when you die.",
            "Owner-only access. Gravestones despawn after a set time.",
            false,
            "textures/ui/gravestone_icon.png",
        );

        this.settings = {
            despawnMinutes: {
                type: "slider",
                label: "Gravestone Despawn Time (Minutes)",
                min: 1,
                max: 120,
                step: 1,
                tooltip: "How long a gravestone stays (time the world is running). When it despawns, its items drop on the ground.",
            },
            gravestoneStyle: {
                type: "dropdown",
                label: "Gravestone Style",
                default: 0,
                options: ["Steve", "CTabdul15", "Patrick", "No Head"],
                tooltip: "Choose the visual style of the gravestone.",
            },
            disableBeam: {
                type: "toggle",
                label: "Disable Beacon Beam on Gravestones",
                tooltip: "Disables the beacon beam effect on gravestones.",
            },
            beamStyle: {
                type: "dropdown",
                label: "Gravestone Beam Style",
                default: 0,
                options: ["§fWhite", "§aLime", "§6Orange", "§7light Gray", "§eYellow", "§bAqua", "§1Blue", "§4Red", "§0Black", "§nBrown"],
                tooltip: "Choose the visual style of the gravestone beacon beam.",
            },
            placeOnHighestBlock: {
                type: "toggle",
                label: "Place on Highest Block",
                tooltip: "If enabled, gravestones will spawn at the highest possible Y level (surface). Otherwise, it spawns at your exact death elevation.",
            },
            resetGravestoneData: {
                type: "toggle",
                label: "Reset Gravestone Data",
                tooltip: "Deletes all existing gravestones and their items. Use this only if you want to remove every gravestone.",
            },
        };
        this.isEnabled = false;
        this.despawnMinutes = 30;
        this.disableBeam = false;
        this.gravestoneStyle = 0;
        this.beamStyle = 0;
        this.placeOnHighestBlock = true;
        this.resetGravestoneData = false;
        this.breakPriority = 1000;

        this.graves = new Map();
        this.loaded = false;
        this.clock = 0;
        this.busy = new Set();
        this.expiring = false;
        this.pendingDeaths = new Map();
        this.lastGround = new Map();
        this.lastBeamDistance = new Map();
        this.beamShownTo = new Set();

        world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
            if (!this.isEnabled || deadEntity?.typeId !== "minecraft:player") return;
            const death = { location: { ...deadEntity.location }, dimensionId: deadEntity.dimension.id };
            if (!this.createGrave(deadEntity, death)) this.pendingDeaths.set(deadEntity.id, death);
        });
        world.afterEvents.playerSpawn.subscribe(({ player }) => {
            const death = this.pendingDeaths.get(player.id);
            if (!death) return;
            this.pendingDeaths.delete(player.id);
            if (this.isEnabled) this.createGrave(player, death);
        });
        world.afterEvents.playerLeave.subscribe(({ playerId }) => {
            for (const key of [...this.beamShownTo]) if (key.startsWith(`${playerId}|`)) this.beamShownTo.delete(key);
        });
    }

    onLoad() {
        this.loadGraves();
        if (world.getDynamicProperty(keepInventoryKey) === undefined) world.setDynamicProperty(keepInventoryKey, world.gameRules.keepInventory === true);
        world.gameRules.keepInventory = true;

        if (this.resetGravestoneData) {
            for (const grave of [...this.graves.values()]) this.removeGrave(grave, true);
            this.resetGravestoneData = false;
            moduleManager.saveSettings();
            console.warn("[Gravestone] Gravestone data has been reset.");
        }
    }

    onUnload() {
        const original = world.getDynamicProperty(keepInventoryKey);
        if (typeof original === "boolean") world.gameRules.keepInventory = original;
        world.setDynamicProperty(keepInventoryKey, undefined);
        for (const grave of this.graves.values()) this.removeBeam(grave);
    }

    loadGraves() {
        if (this.loaded) return;
        this.loaded = true;
        const clock = world.getDynamicProperty(clockKey);
        this.clock = typeof clock === "number" ? clock : 0;
        for (const id of readJson(world.getDynamicProperty(indexKey), [])) {
            const grave = readJson(world.getDynamicProperty(recordPrefix + id), undefined);
            if (grave?.id) this.graves.set(grave.id, grave);
        }
        this.migrateLegacyGraves();
    }

    migrateLegacyGraves() {
        const legacy = readJson(world.getDynamicProperty(legacyKey), undefined);
        if (!legacy || typeof legacy !== "object") return;
        let n = 0;
        for (const [key, old] of Object.entries(legacy)) {
            const [x, y, z, dimensionId] = key.split(",");
            const remaining = Math.ceil(((old.despawnTimestamp ?? 0) - Date.now()) / 1000);
            const grave = {
                id: `legacy_${Date.now().toString(36)}_${n++}`,
                ownerId: old.ownerId,
                ownerName: old.ownerName ?? "Unknown",
                dimensionId,
                x: parseInt(x),
                y: parseInt(y),
                z: parseInt(z),
                entityId: undefined,
                labelId: old.entityId ?? undefined,
                beamId: old.beamId ?? undefined,
                structure: old.structureName ?? undefined,
                structureOffset: 0,
                expiresAt: this.clock + Math.max(remaining, this.despawnMinutes * 60),
                legacy: true,
            };
            this.saveGrave(grave);
        }
        world.setDynamicProperty(legacyKey, undefined);
        if (n > 0) console.warn(`[Gravestone] Moved ${n} gravestone(s) to the new storage.`);
    }

    saveGrave(grave) {
        this.graves.set(grave.id, grave);
        world.setDynamicProperty(recordPrefix + grave.id, JSON.stringify(grave));
        this.saveIndex();
    }

    deleteGrave(grave) {
        this.graves.delete(grave.id);
        world.setDynamicProperty(recordPrefix + grave.id, undefined);
        this.saveIndex();
    }

    saveIndex() {
        world.setDynamicProperty(indexKey, JSON.stringify([...this.graves.keys()]));
    }

    graveAt(location, dimensionId) {
        for (const grave of this.graves.values()) {
            if (grave.dimensionId === dimensionId && grave.x === location.x && grave.y === location.y && grave.z === location.z) return grave;
        }
        return undefined;
    }

    createGrave(player, death) {
        let inventory, equippable;
        try {
            inventory = player.getComponent("inventory")?.container;
            equippable = player.getComponent("equippable");
        } catch (e) { }
        if (!inventory) return false;

        const entries = [];
        for (let slot = 0; slot < inventory.size; slot++) {
            const item = inventory.getItem(slot);
            if (!item || item.keepOnDeath) continue;
            if (hasVanishing(item)) {
                inventory.setItem(slot, undefined);
                continue;
            }
            entries.push({ item, slot });
        }
        if (equippable) {
            equipmentSlots.forEach((equipmentSlot, k) => {
                const item = equippable.getEquipment(equipmentSlot);
                if (!item || item.keepOnDeath) return;
                if (hasVanishing(item)) {
                    equippable.setEquipment(equipmentSlot, undefined);
                    return;
                }
                entries.push({ item, slot: 36 + k });
            });
        }
        let xp = 0;
        try {
            xp = getTotalExperience(player);
        } catch (e) { }
        if (entries.length === 0 && xp <= 0) {
            CTsAPI.msg.sendInfoMessage(player, "§7You died, but had no items or experience to save in a gravestone.");
            return true;
        }

        const dimension = world.getDimension(death.dimensionId);
        const spot = this.findGraveSpot(player, death, dimension);
        if (!spot) {
            CTsAPI.msg.sendErrorMessage(player, "§cNo safe place for a gravestone was found. §7You kept your items.");
            return true;
        }

        const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
        let storage;
        try {
            storage = dimension.spawnEntity(storageTypeId, { x: spot.x + 0.5, y: spot.y + 1, z: spot.z + 0.5 });
            const container = storage.getComponent("inventory").container;
            entries.forEach((entry, k) => container.setItem(k, entry.item));
            let stored = 0;
            for (let k = 0; k < container.size; k++) if (container.getItem(k)) stored++;
            if (stored !== entries.length) throw new Error(`stored ${stored} of ${entries.length} items`);
            storage.setDynamicProperty("es:graveId", id);
            storage.setDynamicProperty("es:ownerId", player.id);
            storage.setDynamicProperty("es:ownerName", player.name);
            storage.setDynamicProperty("es:slots", JSON.stringify(entries.map((entry) => entry.slot)));
            storage.setDynamicProperty("es:xp", xp);
            storage.nameTag = graveLabel(player.name, this.despawnMinutes * 60);
        } catch (e) {
            console.error(`[Gravestone] Failed to store items: ${e}`);
            try {
                if (storage?.isValid) storage.remove();
            } catch (e2) { }
            CTsAPI.msg.sendErrorMessage(player, "§cThe gravestone could not be created. §7You kept your items.");
            return true;
        }

        for (const entry of entries) {
            try {
                if (entry.slot < 36) inventory.setItem(entry.slot, undefined);
                else equippable?.setEquipment(equipmentSlots[entry.slot - 36], undefined);
            } catch (e) { }
        }
        if (xp > 0) {
            try {
                player.resetLevel();
            } catch (e) { }
        }

        if (spot.platform) {
            for (let dx = -1; dx <= 1; dx++) {
                for (let dz = -1; dz <= 1; dz++) {
                    try {
                        const below = dimension.getBlock({ x: spot.x + dx, y: spot.y - 1, z: spot.z + dz });
                        if (below && (below.isAir || below.isLiquid)) below.setType("minecraft:dirt");
                    } catch (e) { }
                }
            }
        }
        try {
            dimension.getBlock(spot)?.setPermutation(BlockPermutation.resolve(graveBlockId, { "es:style": this.gravestoneStyle }));
        } catch (e) {
            console.error(`[Gravestone] Failed to place the gravestone block: ${e}`);
        }

        const grave = {
            id,
            ownerId: player.id,
            ownerName: player.name,
            dimensionId: dimension.id,
            x: spot.x,
            y: spot.y,
            z: spot.z,
            entityId: storage.id,
            labelId: undefined,
            beamId: undefined,
            structure: undefined,
            structureOffset: 1,
            expiresAt: this.clock + this.despawnMinutes * 60,
        };
        this.saveGrave(grave);
        system.runTimeout(() => this.backupGrave(grave.id), 10);
        CTsAPI.msg.sendSuccessMessage(player, `§7Your items and experience are safe in a gravestone at §b${spot.x} ${spot.y} ${spot.z}§7. Use §b/es:graves§7 to see your gravestones.`);
        return true;
    }

    backupGrave(id) {
        const grave = this.graves.get(id);
        if (!grave) return;
        try {
            const storage = world.getEntity(grave.entityId);
            if (!storage?.isValid) return;
            const name = `es_grave:${grave.id}`;
            const location = { x: grave.x, y: grave.y + 1, z: grave.z };
            try {
                world.structureManager.delete(name);
            } catch (e) { }
            world.structureManager.createFromWorld(name, world.getDimension(grave.dimensionId), location, location, {
                includeBlocks: false,
                includeEntities: true,
                saveMode: StructureSaveMode.World,
            });
            grave.structure = name;
            grave.structureOffset = 1;
            this.saveGrave(grave);
        } catch (e) {
            console.warn(`[Gravestone] Backup of gravestone ${id} failed: ${e}`);
        }
    }

    findGraveSpot(player, death, dimension) {
        const min = dimension.heightRange.min;
        const max = dimension.heightRange.max - 2;
        let base;
        const inVoid = death.location.y < min + 1;
        if (!inVoid) {
            const x = Math.floor(death.location.x);
            const z = Math.floor(death.location.z);
            const floorY = this.findFloor(dimension, x, z, death.location.y);
            if (floorY !== undefined) base = { x, y: floorY + 1, z };
        }
        if (!base) {
            const ground = this.lastGround.get(player.id);
            if (ground && ground.dimensionId === dimension.id) base = { x: ground.x, y: ground.y, z: ground.z };
        }
        if (!base) return undefined;

        for (const strict of [true, false]) {
            for (let r = 0; r <= 3; r++) {
                for (let dy = 0; dy <= 2; dy++) {
                    for (let dx = -r; dx <= r; dx++) {
                        for (let dz = -r; dz <= r; dz++) {
                            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
                            const spot = { x: base.x + dx, y: base.y + dy, z: base.z + dz };
                            if (spot.y <= min || spot.y > max) continue;
                            try {
                                const block = dimension.getBlock(spot);
                                const below = dimension.getBlock({ x: spot.x, y: spot.y - 1, z: spot.z });
                                if (!block || !below || !isFree(block) || this.graveAt(spot, dimension.id)) continue;
                                if (below.typeId === graveBlockId) continue;
                                if (strict && (below.isAir || replaceableBlocks.has(below.typeId))) continue;
                                return { ...spot, platform: below.isAir || below.isLiquid || replaceableBlocks.has(below.typeId) };
                            } catch (e) { }
                        }
                    }
                }
            }
        }
        return undefined;
    }

    findFloor(dimension, x, z, deathY) {
        const min = dimension.heightRange.min;
        const max = dimension.heightRange.max - 3;
        const blockAt = (y) => {
            try {
                return dimension.getBlock({ x, y, z });
            } catch (e) {
                return undefined;
            }
        };
        const deathBlockY = Math.min(max, Math.max(min, Math.floor(deathY)));
        if (this.placeOnHighestBlock) {
            const start = dimension.id === "minecraft:nether" ? deathBlockY : max;
            for (let y = start; y >= min; y--) {
                const block = blockAt(y);
                if (block && !block.isAir && !replaceableBlocks.has(block.typeId) && block.typeId !== graveBlockId) return y;
            }
            return undefined;
        }
        const here = blockAt(deathBlockY);
        if (here && !isFree(here)) {
            for (let y = deathBlockY + 1; y <= Math.min(max, deathBlockY + 16); y++) {
                const block = blockAt(y);
                if (block && isFree(block)) return y - 1;
            }
            return undefined;
        }
        for (let y = deathBlockY - 1; y >= min; y--) {
            const block = blockAt(y);
            if (block && !block.isAir && !block.isLiquid && !replaceableBlocks.has(block.typeId) && block.typeId !== graveBlockId) return y;
        }
        return undefined;
    }

    isStorageOf(entity, grave) {
        try {
            if (!entity?.isValid || entity.typeId !== storageTypeId) return false;
            if (entity.getDynamicProperty("es:graveId") === grave.id) return true;
            return grave.legacy === true && entity.id !== grave.labelId && entity.getDynamicProperty("es:slotMapping") !== undefined;
        } catch (e) {
            return false;
        }
    }

    findStorage(grave) {
        const byId = grave.entityId ? world.getEntity(grave.entityId) : undefined;
        if (this.isStorageOf(byId, grave)) return byId;
        try {
            const dimension = world.getDimension(grave.dimensionId);
            const near = dimension.getEntities({ type: storageTypeId, location: { x: grave.x + 0.5, y: grave.y + 1, z: grave.z + 0.5 }, maxDistance: 3 });
            const found = near.find((entity) => this.isStorageOf(entity, grave));
            if (found) {
                grave.entityId = found.id;
                this.saveGrave(grave);
            }
            return found;
        } catch (e) {
            return undefined;
        }
    }

    isLoaded(grave) {
        try {
            return world.getDimension(grave.dimensionId).getBlock({ x: grave.x, y: grave.y, z: grave.z }) !== undefined;
        } catch (e) {
            return false;
        }
    }

    async waitForStorage(grave, ticks) {
        for (let i = 0; i < ticks; i++) {
            await system.waitTicks(1);
            const storage = this.findStorage(grave);
            if (storage) return storage;
        }
        return undefined;
    }

    async loadStorage(grave) {
        const dimension = world.getDimension(grave.dimensionId);
        let release = () => { };
        let storage = this.findStorage(grave);
        if (!storage && !this.isLoaded(grave)) {
            const manager = world.tickingAreaManager;
            const areaId = `es_grave_${grave.id}`.slice(0, 32);
            const options = { dimension, from: { x: grave.x, y: grave.y, z: grave.z }, to: { x: grave.x, y: grave.y + 1, z: grave.z } };
            try {
                if (!manager.hasTickingArea(areaId)) {
                    if (!manager.hasCapacity(options)) return { storage: undefined, loaded: false, release };
                    await manager.createTickingArea(areaId, options);
                }
                release = () => {
                    try {
                        manager.removeTickingArea(areaId);
                    } catch (e) { }
                };
            } catch (e) {
                console.warn(`[Gravestone] Could not load the area of gravestone ${grave.id}: ${e}`);
                return { storage: undefined, loaded: false, release };
            }
            storage = await this.waitForStorage(grave, 40);
        }
        if (!this.isLoaded(grave)) return { storage, loaded: false, release };
        if (!storage && grave.structure) {
            try {
                world.structureManager.place(grave.structure, dimension, { x: grave.x, y: grave.y + (grave.structureOffset ?? 0), z: grave.z }, { includeBlocks: false, includeEntities: true });
                storage = await this.waitForStorage(grave, 40);
            } catch (e) {
                console.warn(`[Gravestone] Could not place the backup of gravestone ${grave.id}: ${e}`);
            }
        }
        return { storage, loaded: true, release };
    }

    transferToPlayer(player, storage, dropAt) {
        const container = storage.getComponent("inventory").container;
        const inventory = player.getComponent("inventory").container;
        const equippable = player.getComponent("equippable");
        const slots = readJson(storage.getDynamicProperty("es:slots"), undefined) ?? readJson(storage.getDynamicProperty("es:slotMapping"), {});
        let dropped = 0;
        for (let i = 0; i < container.size; i++) {
            const item = container.getItem(i);
            if (!item) continue;
            container.setItem(i, undefined);
            const slot = slots?.[i];
            let rest = item;
            try {
                if (typeof slot === "number" && slot < 36 && !inventory.getItem(slot)) {
                    inventory.setItem(slot, item);
                    rest = undefined;
                } else if (typeof slot === "number" && slot >= 36 && equippable && equipmentSlots[slot - 36] && !equippable.getEquipment(equipmentSlots[slot - 36])) {
                    equippable.setEquipment(equipmentSlots[slot - 36], item);
                    rest = undefined;
                }
            } catch (e) {
                rest = item;
            }
            if (rest) rest = inventory.addItem(rest);
            if (rest) {
                player.dimension.spawnItem(rest, dropAt);
                dropped++;
            }
        }
        const xp = storage.getDynamicProperty("es:xp");
        if (typeof xp === "number" && xp > 0) CTsAPI.utils.addExperience(player, xp);
        return dropped;
    }

    async recover(player, grave, remote) {
        if (this.busy.has(grave.id)) return;
        this.busy.add(grave.id);
        let release = () => { };
        try {
            const loaded = await this.loadStorage(grave);
            release = loaded.release;
            if (!player.isValid || !this.graves.has(grave.id)) return;
            if (!loaded.storage) {
                if (loaded.loaded && !grave.structure) {
                    this.removeGrave(grave, false);
                    CTsAPI.msg.sendErrorMessage(player, "§cThis gravestone was empty or its items were removed.");
                } else {
                    CTsAPI.msg.sendErrorMessage(player, "§cThe gravestone's items could not be loaded right now. §7Nothing was lost, try again in a moment.");
                }
                return;
            }
            const dropAt = remote ? player.location : { x: grave.x + 0.5, y: grave.y + 1, z: grave.z + 0.5 };
            const dropped = this.transferToPlayer(player, loaded.storage, dropAt);
            this.removeGrave(grave, true);
            CTsAPI.msg.sendSuccessMessage(player, "§7You have recovered the items from your gravestone.");
            if (dropped > 0) CTsAPI.msg.sendInfoMessage(player, "§eYour inventory was full§7, so some items were dropped on the ground.");
        } catch (e) {
            console.error(`[Gravestone] Failed to recover gravestone ${grave.id}: ${e} ${e?.stack ?? ""}`);
            CTsAPI.msg.sendErrorMessage(player, "§cAn error occurred while recovering your items. §7Your gravestone is still there.");
        } finally {
            release();
            this.busy.delete(grave.id);
        }
    }

    async expire(grave) {
        if (this.busy.has(grave.id)) return;
        this.busy.add(grave.id);
        let release = () => { };
        try {
            const loaded = await this.loadStorage(grave);
            release = loaded.release;
            if (!loaded.loaded || !this.graves.has(grave.id)) return;
            if (loaded.storage) {
                const dimension = world.getDimension(grave.dimensionId);
                const container = loaded.storage.getComponent("inventory").container;
                const dropAt = { x: grave.x + 0.5, y: grave.y + 1, z: grave.z + 0.5 };
                for (let i = 0; i < container.size; i++) {
                    const item = container.getItem(i);
                    if (!item) continue;
                    container.setItem(i, undefined);
                    dimension.spawnItem(item, dropAt);
                }
            }
            this.removeGrave(grave, true);
        } catch (e) {
            console.error(`[Gravestone] Failed to despawn gravestone ${grave.id}: ${e}`);
        } finally {
            release();
            this.busy.delete(grave.id);
        }
    }

    removeGrave(grave, removeStorage) {
        const dimension = world.getDimension(grave.dimensionId);
        if (removeStorage) {
            try {
                const storage = this.findStorage(grave);
                if (storage?.isValid) storage.remove();
            } catch (e) { }
        }
        try {
            const label = grave.labelId ? world.getEntity(grave.labelId) : undefined;
            if (label?.isValid) label.remove();
        } catch (e) { }
        this.removeBeam(grave);
        try {
            const block = dimension.getBlock({ x: grave.x, y: grave.y, z: grave.z });
            if (block?.typeId === graveBlockId) block.setType("minecraft:air");
        } catch (e) { }
        if (grave.structure) {
            try {
                world.structureManager.delete(grave.structure);
            } catch (e) { }
        }
        this.deleteGrave(grave);
    }

    removeBeam(grave) {
        try {
            const beam = grave.beamId ? world.getEntity(grave.beamId) : undefined;
            if (beam?.isValid) beam.remove();
        } catch (e) { }
        if (grave.beamId) this.lastBeamDistance.delete(grave.beamId);
        grave.beamId = undefined;
    }

    onPlayerBreak(event) {
        const { block, player } = event;
        if (block.typeId !== graveBlockId) return;
        event.handled = true;
        event.cancel = true;
        const location = { x: block.location.x, y: block.location.y, z: block.location.z };
        const dimensionId = block.dimension.id;
        system.run(() => {
            if (player.getGameMode() !== "Creative") return this.interact(player, location, dimensionId);
            this.confirmBreak(player, location, dimensionId);
        });
    }

    interact(player, location, dimensionId) {
        if (!this.isEnabled) return;
        const grave = this.graveAt(location, dimensionId);
        if (!grave) {
            const storage = this.adoptStorageAt(location, dimensionId);
            if (storage) return this.interact(player, location, dimensionId);
            try {
                const block = world.getDimension(dimensionId).getBlock(location);
                if (block?.typeId === graveBlockId) block.setType("minecraft:air");
            } catch (e) { }
            CTsAPI.msg.sendInfoMessage(player, "§7This gravestone was empty.");
            return;
        }
        if (grave.ownerId !== player.id) {
            CTsAPI.utils.actionBar(player, "§cThis is not your gravestone!");
            return;
        }
        this.recover(player, grave, false);
    }

    confirmBreak(player, location, dimensionId) {
        const form = new MessageFormData()
            .title("Break Gravestone?")
            .body("Breaking the gravestone will permanently delete it and its contents. Are you sure you want to do this?")
            .button1("No, keep it")
            .button2("Yes, break it");
        form.show(player).then((response) => {
            if (response.selection !== 1) return CTsAPI.msg.sendInfoMessage(player, "§7The gravestone will remain intact.");
            const grave = this.graveAt(location, dimensionId);
            if (grave) this.removeGrave(grave, true);
            else {
                try {
                    world.getDimension(dimensionId).getBlock(location)?.setType("minecraft:air");
                } catch (e) { }
            }
            CTsAPI.msg.sendSuccessMessage(player, "§7The gravestone has been broken and removed.");
        });
    }

    adoptStorageAt(location, dimensionId) {
        try {
            const dimension = world.getDimension(dimensionId);
            const near = dimension.getEntities({ type: storageTypeId, location: { x: location.x + 0.5, y: location.y + 1, z: location.z + 0.5 }, maxDistance: 2 });
            for (const entity of near) {
                if (this.adoptStorage(entity, location)) return entity;
            }
        } catch (e) { }
        return undefined;
    }

    adoptStorage(entity, location) {
        const id = entity.getDynamicProperty("es:graveId");
        const ownerId = entity.getDynamicProperty("es:ownerId");
        if (typeof id !== "string" || typeof ownerId !== "string" || this.graves.has(id)) return false;
        const at = location ?? { x: Math.floor(entity.location.x), y: Math.floor(entity.location.y) - 1, z: Math.floor(entity.location.z) };
        this.saveGrave({
            id,
            ownerId,
            ownerName: String(entity.getDynamicProperty("es:ownerName") ?? "Unknown"),
            dimensionId: entity.dimension.id,
            x: at.x,
            y: at.y,
            z: at.z,
            entityId: entity.id,
            labelId: undefined,
            beamId: undefined,
            structure: undefined,
            structureOffset: 1,
            expiresAt: this.clock + this.despawnMinutes * 60,
        });
        console.warn(`[Gravestone] Found a gravestone with items that had no data, it was restored.`);
        return true;
    }

    tick() {
        const tick = system.currentTick;
        if (tick % 20 === 0) this.trackGround();
        if (tick % 3 === 0) this.updateBeams();
        if (tick % 100 === 0) this.updateGraves();
        if (tick % 200 === 0) this.cleanupEntities();
    }

    trackGround() {
        for (const player of world.getAllPlayers()) {
            try {
                if (!player.isOnGround || player.isInWater) continue;
                const { x, y, z } = player.location;
                this.lastGround.set(player.id, { dimensionId: player.dimension.id, x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
            } catch (e) { }
        }
    }

    updateGraves() {
        this.clock += 5;
        world.setDynamicProperty(clockKey, this.clock);
        for (const grave of [...this.graves.values()]) {
            const remaining = grave.expiresAt - this.clock;
            if (remaining <= 0) {
                if (!this.expiring && !this.busy.has(grave.id)) {
                    this.expiring = true;
                    this.expire(grave).finally(() => (this.expiring = false));
                }
                continue;
            }
            try {
                const storage = grave.entityId ? world.getEntity(grave.entityId) : undefined;
                if (storage?.isValid) storage.nameTag = graveLabel(grave.ownerName, remaining);
                const label = grave.labelId ? world.getEntity(grave.labelId) : undefined;
                if (label?.isValid) label.nameTag = graveLabel(grave.ownerName, remaining);
            } catch (e) { }
        }
    }

    cleanupEntities() {
        const known = new Set();
        const beams = new Set();
        for (const grave of this.graves.values()) {
            if (grave.entityId) known.add(grave.entityId);
            if (grave.labelId) known.add(grave.labelId);
            if (grave.beamId) beams.add(grave.beamId);
        }
        const dimensions = new Set(world.getAllPlayers().map((player) => player.dimension.id));
        for (const dimensionId of dimensions) {
            const dimension = world.getDimension(dimensionId);
            try {
                for (const entity of dimension.getEntities({ type: storageTypeId })) {
                    if (known.has(entity.id) || this.busy.size > 0) continue;
                    if (entity.getDynamicProperty("es:backpackId") !== undefined) continue;
                    const graveId = entity.getDynamicProperty("es:graveId");
                    if (typeof graveId === "string" && this.graves.has(graveId)) continue;
                    if (!hasItems(entity)) entity.remove();
                    else this.adoptStorage(entity);
                }
                for (const entity of dimension.getEntities({ type: beamTypeId })) {
                    if (!beams.has(entity.id)) entity.remove();
                }
            } catch (e) { }
        }
    }

    updateBeams() {
        for (const player of world.getAllPlayers()) {
            for (const grave of this.graves.values()) {
                if (grave.ownerId !== player.id) continue;
                if (this.disableBeam || grave.dimensionId !== player.dimension.id) {
                    if (grave.beamId) this.removeBeam(grave);
                    continue;
                }
                try {
                    this.updateBeam(player, grave);
                } catch (e) { }
            }
        }
    }

    updateBeam(player, grave) {
        const playerPos = player.location;
        const target = { x: grave.x + 0.5, y: grave.y, z: grave.z + 0.5 };
        const far = towards(playerPos, target, 34);
        let beam = grave.beamId ? world.getEntity(grave.beamId) : undefined;
        if (!beam?.isValid) {
            beam = player.dimension.spawnEntity(beamTypeId, far);
            beam.setProperty("es:color_index", this.beamStyle);
            grave.beamId = beam.id;
            this.saveGrave(grave);
        }
        const shownKey = `${player.id}|${beam.id}`;
        if (!this.beamShownTo.has(shownKey)) {
            player.setPropertyOverrideForEntity(beam, "es:show", true);
            this.beamShownTo.add(shownKey);
        }
        const distance = Math.floor(horizontalDistance(playerPos, target));
        if (this.lastBeamDistance.get(beam.id) === distance) return;
        this.lastBeamDistance.set(beam.id, distance);
        if (distance > 34) beam.tryTeleport(far, { rotation: { x: 0, y: 0 } });
        else beam.tryTeleport({ x: target.x, y: playerPos.y - 2, z: target.z }, { rotation: { x: 0, y: 0 } });
    }

    async showGravesMenu(player) {
        const myGraves = [...this.graves.values()].filter((grave) => grave.ownerId === player.id);
        if (myGraves.length === 0) {
            CTsAPI.msg.sendInfoMessage(player, "§7You have no active gravestones.");
            return;
        }
        const form = new ActionFormData().title("My Gravestones").body("Select a gravestone to view details or recover items.");
        for (const grave of myGraves) {
            const time = CTsAPI.utils.formatTimeFull(Math.max(0, grave.expiresAt - this.clock));
            form.button(`§b${grave.x}, ${grave.y}, ${grave.z}\n§8${grave.dimensionId.replace("minecraft:", "")} - ${time}`, "textures/ui/gravestone_icon");
        }
        const { selection, canceled } = await form.show(player);
        if (canceled || selection === undefined) return;
        this.showGraveDetailsMenu(player, myGraves[selection]);
    }

    async showGraveDetailsMenu(player, grave) {
        const time = CTsAPI.utils.formatTimeFull(Math.max(0, grave.expiresAt - this.clock));
        const form = new ActionFormData()
            .title("Gravestone Details")
            .body(`§7Name: §b${grave.ownerName}\n§7Location: §b${grave.x}, ${grave.y}, ${grave.z}\n§7Dimension: §b${grave.dimensionId.replace("minecraft:", "")}\n§7Despawns in: §b${time}`)
            .button("Recover Items Here", "textures/ui/refresh_light")
            .button("Back", "textures/ui/arrow_left");
        const { selection, canceled } = await form.show(player);
        if (canceled) return;
        if (selection === 0) {
            if (!this.graves.has(grave.id)) return CTsAPI.msg.sendErrorMessage(player, "§cThis gravestone no longer exists.");
            CTsAPI.msg.sendInfoMessage(player, "§7Loading your gravestone...");
            this.recover(player, grave, true);
        } else this.showGravesMenu(player);
    }
}

function readJson(value, fallback) {
    if (typeof value !== "string") return fallback;
    try {
        return JSON.parse(value);
    } catch (e) {
        return fallback;
    }
}

function isFree(block) {
    return block.isAir || block.isLiquid || replaceableBlocks.has(block.typeId);
}

function hasVanishing(item) {
    try {
        return item.getComponent("minecraft:enchantable")?.hasEnchantment("vanishing") === true;
    } catch (e) {
        return false;
    }
}

function hasItems(entity) {
    try {
        const container = entity.getComponent("inventory")?.container;
        if (!container) return false;
        for (let i = 0; i < container.size; i++) if (container.getItem(i)) return true;
    } catch (e) { }
    return false;
}

function graveLabel(ownerName, seconds) {
    return `§b${ownerName}'s§6 Grave\n§7${CTsAPI.utils.formatTimeFull(Math.max(0, seconds))}`;
}

function towards(from, to, length) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const distance = Math.sqrt(dx * dx + dz * dz);
    if (distance === 0) return { x: from.x, y: from.y, z: from.z };
    return { x: from.x + (dx / distance) * length, y: from.y, z: from.z + (dz / distance) * length };
}

function horizontalDistance(a, b) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    return Math.sqrt(dx * dx + dz * dz);
}

function getExperienceForLevel(level) {
    if (level <= 16) return level * level + 6 * level;
    if (level <= 31) return 2.5 * level * level - 40.5 * level + 360;
    return 4.5 * level * level - 162.5 * level + 2220;
}

function getTotalExperience(player) {
    return getExperienceForLevel(player.level) + player.xpEarnedAtCurrentLevel;
}

const gravestoneModule = new GravestoneModule();
moduleManager.registerModule(gravestoneModule);

system.beforeEvents.startup.subscribe(({ blockComponentRegistry, customCommandRegistry }) => {
    blockComponentRegistry.registerCustomComponent("es:gravestone", {
        onPlayerInteract: ({ block, player }) => {
            if (!player) return;
            const location = { x: block.location.x, y: block.location.y, z: block.location.z };
            const dimensionId = block.dimension.id;
            system.run(() => gravestoneModule.interact(player, location, dimensionId));
        },
    });

    customCommandRegistry.registerCommand(
        {
            name: "es:graves",
            description: "Manage your active gravestones.",
            permissionLevel: CommandPermissionLevel.Any,
            cheatsRequired: false,
        },
        (origin) => {
            const player = origin.sourceEntity;
            if (player?.typeId !== "minecraft:player") return;
            system.run(() => {
                if (gravestoneModule.isEnabled) gravestoneModule.showGravesMenu(player);
                else CTsAPI.msg.sendErrorMessage(player, "§cThe Gravestone module is currently disabled.");
            });
        },
    );
});
