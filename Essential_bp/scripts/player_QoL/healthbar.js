import { system, TextPrimitive, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const oldHealthbarTypeId = "es:healthbar";
const oldTargetTag = "es_healthbar_target";

class HealthbarModule extends Module {
    constructor() {
        super(
            "Healthbar",
            "Displays a health indicator above entities.",
            "Shows health when looking at a mob or when it's damaged. Configurable style.",
            true,
            "textures/ui/heart_new.png",
        );

        this.settings = {
            displayStyle: {
                type: "dropdown",
                label: "Display Style",
                options: ["Bar", "Numeric (Current/Max)", "Numeric (Current)", "Hearts"],
                tooltip: "How the health indicator is displayed.",
            },
            visibleTo: {
                type: "dropdown",
                label: "Visible To",
                options: ["Everyone", "Only the player who looks at it or hits it"],
                tooltip: "Who can see the health indicator.",
            },
            showOnLook: {
                type: "toggle",
                label: "Show on Look",
                tooltip: "Display healthbar when looking at an entity.",
            },
            showOnDamage: {
                type: "toggle",
                label: "Show on Damage",
                tooltip: "Display healthbar for a short time after an entity is damaged.",
            },
            showForPlayer: {
                type: "toggle",
                label: "Show for Player",
                tooltip: "Display healthbar for the player.",
            },
            displayDuration: {
                type: "slider",
                label: "Display Duration (seconds)",
                min: 1,
                max: 30,
                step: 1,
                tooltip: "How long the healthbar stays visible after being triggered.",
            },
            renderDistance: {
                type: "slider",
                label: "Render Distance (blocks)",
                min: 8,
                max: 64,
                step: 4,
                tooltip: "How far away the healthbar can be seen.",
            },
            hideBehindBlocks: {
                type: "toggle",
                label: "Hide Behind Blocks",
                tooltip: "Blocks and entities in front of the healthbar hide it.",
            },
            disableCustomEntities: {
                type: "toggle",
                label: "Disable Custom Entities",
                tooltip: "Prevent custom entities from having healthbars displayed.",
            },
            filteredMobs: {
                type: "textField",
                placeholder: "npc,armor_stand",
                label: "Filtered Mobs",
                tooltip: "Mobs that will not have healthbars displayed.",
            },
            toggleWhiteBlackList: {
                type: "toggle",
                label: "Toggle Whitelist/Blacklist",
                tooltip: "If enabled, only mobs in the filtered list will have healthbars displayed. If disabled, mobs in the filtered list will be ignored.",
            },
        };

        this.displayStyle = 3;
        this.visibleTo = 0;
        this.showOnLook = true;
        this.showOnDamage = true;
        this.showForPlayer = false;
        this.displayDuration = 5;
        this.renderDistance = 32;
        this.hideBehindBlocks = false;
        this.disableCustomEntities = false;
        this.filteredMobs = "npc,armor_stand";
        this.toggleWhiteBlackList = false;

        this.healthbars = new Map();

        world.afterEvents.entityHealthChanged.subscribe(({ entity }) => {
            if (!this.isEnabled) return;
            const healthbar = this.healthbars.get(entity.id);
            if (healthbar) this.refresh(healthbar);
        });
        world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource }) => {
            if (!this.isEnabled || !this.showOnDamage) return;
            const attacker = damageSource?.damagingEntity;
            const player = attacker?.typeId === "minecraft:player" ? attacker : undefined;
            if (this.visibleTo === 1 && !player) return;
            this.show(hurtEntity, player);
        });
        world.afterEvents.entityDie.subscribe(({ deadEntity }) => this.removeHealthbar(deadEntity.id));
        world.afterEvents.entityRemove.subscribe(({ removedEntityId }) => this.removeHealthbar(removedEntityId));
    }

    onLoad() {
        this.removeOldHealthbarEntities();
    }

    onUnload() {
        for (const id of [...this.healthbars.keys()]) this.removeHealthbar(id);
    }

    tick() {
        if (this.showOnLook && system.currentTick % 2 === 0) {
            for (const player of world.getAllPlayers()) {
                const hit = player.getEntitiesFromViewDirection({ maxDistance: 15 })[0];
                if (hit) this.show(hit.entity, player);
            }
        }
        if (system.currentTick % 5 === 0) {
            for (const healthbar of this.healthbars.values()) this.refresh(healthbar);
        }
    }

    filteredMobList() {
        return this.filteredMobs
            .split(",")
            .map((mob) => mob.trim())
            .filter((mob) => mob.length > 0);
    }

    shouldSkip(entity) {
        if (!entity?.isValid) return true;
        if (entity.typeId === oldHealthbarTypeId || entity.typeId.startsWith("es:")) return true;
        if (entity.typeId === "minecraft:player" && !this.showForPlayer) return true;
        if (this.disableCustomEntities && !entity.typeId.startsWith("minecraft:")) return true;
        const list = this.filteredMobList();
        const shortId = entity.typeId.split(":").pop();
        const listed = list.includes(entity.typeId) || list.includes(shortId);
        return this.toggleWhiteBlackList ? !listed : listed;
    }

    show(entity, viewer) {
        if (this.shouldSkip(entity)) return;
        const health = entity.getComponent("health");
        if (!health || health.currentValue <= 0) return;
        if (entity.hasTag(oldTargetTag)) this.clearOldTarget(entity);

        const expiry = system.currentTick + this.displayDuration * 20;
        let healthbar = this.healthbars.get(entity.id);
        if (!healthbar) {
            healthbar = { id: entity.id, entity, shape: undefined, text: "", viewerKey: "", expiry: 0, viewers: new Map() };
            this.healthbars.set(entity.id, healthbar);
        }
        healthbar.expiry = expiry;
        if (viewer) healthbar.viewers.set(viewer.id, { player: viewer, expiry });
        this.refresh(healthbar);
    }

    refresh(healthbar) {
        const { entity } = healthbar;
        const now = system.currentTick;
        const health = entity?.isValid ? entity.getComponent("health") : undefined;
        if (!health || health.currentValue <= 0 || now > healthbar.expiry) return this.removeHealthbar(healthbar.id, healthbar);

        let viewers = [];
        if (this.visibleTo === 1) {
            for (const [id, viewer] of healthbar.viewers) {
                if (now > viewer.expiry || !viewer.player.isValid) healthbar.viewers.delete(id);
            }
            viewers = [...healthbar.viewers.values()].map((viewer) => viewer.player);
            if (viewers.length === 0) return this.removeHealthbar(healthbar.id, healthbar);
        }

        const text = (entity.nameTag ? `${entity.nameTag}\n` : "") + this.generateHealthbarText(health.currentValue, health.effectiveMax);
        const offset = { x: 0, y: entity.getHeadLocation().y - entity.location.y + 0.6, z: 0 };

        if (healthbar.shape && healthbar.dimensionId !== entity.dimension.id) {
            this.removeShape(healthbar);
        }
        if (!healthbar.shape) {
            const manager = world.primitiveShapesManager;
            if (manager.getShapes().length >= manager.maxShapes) return;
            try {
                const shape = new TextPrimitive(offset, text);
                shape.attachedTo = entity;
                shape.depthTest = this.hideBehindBlocks;
                shape.maximumRenderDistance = this.renderDistance;
                shape.visibleTo = viewers;
                manager.addText(shape, entity.dimension);
                healthbar.shape = shape;
                healthbar.text = text;
                healthbar.viewerKey = viewers.map((player) => player.id).join(",");
                healthbar.dimensionId = entity.dimension.id;
            } catch (error) {
                this.healthbars.delete(healthbar.id);
            }
            return;
        }

        try {
            if (healthbar.text !== text) {
                healthbar.shape.setText(text);
                healthbar.text = text;
            }
            const viewerKey = viewers.map((player) => player.id).join(",");
            if (healthbar.viewerKey !== viewerKey) {
                healthbar.shape.visibleTo = viewers;
                healthbar.viewerKey = viewerKey;
            }
        } catch (error) {
            this.removeHealthbar(healthbar.id, healthbar);
        }
    }

    removeShape(healthbar) {
        try {
            healthbar.shape?.remove();
        } catch (error) { }
        healthbar.shape = undefined;
        healthbar.text = "";
        healthbar.viewerKey = "";
    }

    removeHealthbar(entityId, healthbar = this.healthbars.get(entityId)) {
        if (!healthbar) return;
        this.removeShape(healthbar);
        this.healthbars.delete(entityId);
    }

    clearOldTarget(entity) {
        entity.removeTag(oldTargetTag);
        entity.setDynamicProperty("es_healthbar_id", undefined);
        entity.setDynamicProperty("es_healthbar_expiry", undefined);
    }

    removeOldHealthbarEntities() {
        for (const name of ["overworld", "nether", "the_end"]) {
            try {
                for (const entity of world.getDimension(name).getEntities({ type: oldHealthbarTypeId })) entity.remove();
            } catch (error) { }
        }
    }

    generateHealthbarText(current, max) {
        const health = Math.ceil(current),
            maxHealth = Math.ceil(max),
            percentage = max > 0 ? health / maxHealth : 0,
            color = percentage > 0.5 ? "§a" : percentage > 0.25 ? "§e" : "§c";
        switch (this.displayStyle) {
            case 0: {
                const barLength = 10,
                    filledLength = Math.round(barLength * percentage),
                    bar = "█".repeat(filledLength) + "§7" + "█".repeat(barLength - filledLength);
                return `${color}[${bar}${color}]`;
            }
            case 1:
                return `${color}${health}§f/${maxHealth} §c`;
            case 2:
                return `${color}${health}§c`;
            case 3: {
                const maxHearts = Math.ceil(maxHealth / 2);
                if (maxHearts > 20) return `${color}${health}§f/${String(maxHealth).length <= 10 ? maxHealth : 20} §c`;
                const fullHearts = Math.floor(health / 2),
                    halfHeart = health % 2 === 1;
                let hearts = "§c" + "".repeat(fullHearts);
                if (halfHeart) hearts += "";
                const emptyHearts = maxHearts - fullHearts - (halfHeart ? 1 : 0);
                if (emptyHearts > 0) hearts += "§7" + "".repeat(emptyHearts);
                return hearts;
            }
            default:
                return "";
        }
    }
}

moduleManager.registerModule(new HealthbarModule());
