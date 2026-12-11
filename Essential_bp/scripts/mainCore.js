import {
    world,
    system,
    CommandPermissionLevel,
    CustomCommandParamType,
    PlayerBreakBlockBeforeEvent,
    PlayerInteractWithBlockBeforeEvent,
    ItemUseBeforeEvent,
    PlayerBreakBlockAfterEvent,
} from "@minecraft/server";
import { changelog } from "./changelog.js";
import { createEssentialUI } from "./ui/essential_ui.js";

let latestVersion = changelog[0]?.version;
/**
 * @typedef {import("@minecraft/server").PlayerBreakBlockBeforeEvent} PlayerBreakBlockBeforeEvent
 * @typedef {import("@minecraft/server").PlayerInteractWithBlockBeforeEvent} PlayerInteractWithBlockBeforeEvent
 * @typedef {import("@minecraft/server").ItemUseBeforeEvent} ItemUseBeforeEvent
 */
/**
 * A base class for creating modular features for Essential++.
 * Each major feature (like Skills, Daily Rewards, etc.) should extend this class.
 */
class Module {
    /**
     * @param {string} name The name of the module.
     * @param {string} description A brief description of what the module does.
     * @param {string} [tooltip] An optional tooltip for additional info in the UI.
     * @param {boolean} [isHeavy=false] Whether the module is performance-intensive.
     * @param {string} [texture] An optional texture path for the module icon.
     */
    constructor(name, description, tooltip, isHeavy = false, texture) {
        this.name = name;
        this.description = description;
        this.tooltip = tooltip || "Toggles this module on or off for the entire server.";
        this.isHeavy = isHeavy;
        this.texture = texture || "";
        this.isEnabled = true;
        this.settings = {};
        this.breakPriority = 0; // Default priority for break events
        this.interactPriority = 0; // Default priority for interact events
    }

    /**
     * Called when the module is loaded or enabled.
     * Good for one-time setup or subscribing to events.
     */
    onLoad() {}

    /**
     * Called when the module is unloaded or disabled.
     * Good for cleanup, like unsubscribing from events.
     */
    onUnload() {}

    /**
     * This method is intended to be called on every game tick.
     * Subclasses should override this with their specific tick-based logic.
     * Keep this as lightweight as possible for performance.
     */
    tick() {}

    /**
     * Event handler for world.beforeEvents.playerBreakBlock.
     * Modules that handle block breaking should override this.
     * @param {PlayerBreakBlockBeforeEvent} event
     */
    onPlayerBreak(event) {
        // Default empty handler
    }

    /**
     * Event handler for world.beforeEvents.playerInteractWithBlock.
     * Modules that handle block interaction should override this.
     * @param {PlayerInteractWithBlockBeforeEvent} event
     */
    onPlayerInteract(event) {}

    /**
     * Event handler for player using an item (e.g., right-clicking with an item).
     * Modules that handle item usage should override this.
     * @param {ItemUseBeforeEvent} event
     */
    onItemUse(event) {}
}

/**
 * Manages all Essential++ modules, including registration,
 * the main update loop, and core commands.
 */
class ModuleManager {
    constructor() {
        this.modules = new Map();
        this.currentTps = 20.0;
        this.settingsId = "essential++:module_settingsv2";
        this.setupEventListeners();
        this.initialize();
    }

    /**
     * Internal method to set up the module manager, including command registration.
     * @private
     */
    initialize() {
        let lastTickTime = Date.now();
        const tickTimes = [];
        const tickSampleSize = 100; // Sample last 100 ticks (5 seconds)

        system.runInterval(() => {
            const now = Date.now();
            const deltaTime = now - lastTickTime;
            lastTickTime = now;

            // Prevent abnormally large deltaTimes from skewing TPS (e.g., after a pause)
            // Cap at 200ms (5 TPS) to prevent extreme drops.
            const cappedDeltaTime = Math.min(deltaTime, 200);

            tickTimes.push(cappedDeltaTime);
            if (tickTimes.length > tickSampleSize) {
                tickTimes.shift();
            }

            if (tickTimes.length > 0) {
                const averageDelta = tickTimes.reduce((a, b) => a + b, 0) / tickTimes.length;
                this.currentTps = 1000 / averageDelta;
            }

            for (const module of this.modules.values()) {
                if (module.isEnabled) {
                    module.tick();
                }
            }
        });
    }

    /**
     * Sets up central event listeners for various Minecraft events.
     * This method acts as a dispatcher, routing events to registered modules
     * based on their priority and enabled status.
     * @private
     */
    setupEventListeners() {
        world.beforeEvents.playerBreakBlock.subscribe((event) => {
            const relevantModules = Array.from(this.modules.values())
                .filter((module) => module.isEnabled && typeof module.onPlayerBreak === "function" && module.breakPriority !== undefined)
                .sort((a, b) => b.breakPriority - a.breakPriority); // Highest priority first

            for (const module of relevantModules) {
                module.onPlayerBreak(event);
            }
        });

        world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
            const relevantModules = Array.from(this.modules.values())
                .filter((module) => module.isEnabled && typeof module.onPlayerInteract === "function" && module.interactPriority !== undefined)
                .sort((a, b) => b.interactPriority - a.interactPriority); // Highest priority first

            for (const module of relevantModules) {
                module.onPlayerInteract(event);
            }
        });

        world.beforeEvents.itemUse.subscribe((event) => {
            const relevantModules = Array.from(this.modules.values())
                .filter((module) => module.isEnabled && typeof module.onItemUse === "function")
                .sort((a, b) => (b.itemUsePriority || 0) - (a.itemUsePriority || 0)); // Highest priority first

            for (const module of relevantModules) {
                module.onItemUse(event);
            }
        });
    }

    loadAndApplySettings() {
        const settingsJSON = world.getDynamicProperty(this.settingsId);
        let savedSettings = {};
        if (settingsJSON && typeof settingsJSON === "string") {
            try {
                savedSettings = JSON.parse(settingsJSON);
            } catch (e) {
                console.error("[Essential++] Failed to parse saved module settings.", e);
                return; // Exit if parsing fails
            }
        }

        for (const [name, module] of this.modules.entries()) {
            const saved = savedSettings[name];
            if (saved) {
                if (typeof saved.isEnabled === "boolean") module.isEnabled = saved.isEnabled;
                for (const key in module.settings) {
                    if (saved[key] !== undefined) {
                        const def = module.settings[key];
                        let val = saved[key];
                        // Coerce type based on setting definition
                        if (def?.type === "slider") val = Number(val);
                        else if (def?.type === "toggle") val = val === true;
                        else if (def?.type === "textField") val = String(val ?? "");
                        else if (def?.type === "dropdown") val = Number(val);
                        module[key] = val;
                    }
                }
            }
            // After settings are applied, call onLoad for enabled modules.
            if (module.isEnabled) {
                try {
                    module.onLoad();
                } catch (e) {
                    console.error(`[Essential++] Error during onLoad for module '${module.name}': ${e}`);
                }
            }
        }
        console.warn(`[Essential++] Successfully loaded and applied module settings.`);
    }

    saveSettings() {
        const settingsToSave = {};
        for (const [name, module] of this.modules.entries()) {
            settingsToSave[name] = {
                isEnabled: module.isEnabled,
            };
            for (const key in module.settings) {
                settingsToSave[name][key] = module[key];
            }
        }
        try {
            world.setDynamicProperty(this.settingsId, JSON.stringify(settingsToSave));
        } catch (e) {
            console.error("[Essential++] Failed to save module settings.", e);
        }
    }

    /**
     * Registers a new module with the manager.
     * @param {Module} module The module instance to register.
     */
    registerModule(module) {
        if (!(module instanceof Module)) {
            console.warn(`[Essential++] Attempted to register an object that is not a Module.`);
            return;
        }
        if (this.modules.has(module.name)) {
            console.warn(`[Essential++] A module with the name "${module.name}" is already registered.`);
            return;
        }

        this.modules.set(module.name, module);
        // console.warn(`[Essential++] Module "${module.name}" registered.`);
    }

    /**
     * Opens the module list (needs config access).
     * @param {import("@minecraft/server").Player} player
     */
    showMainMenuCommand(player) {
        return ui.openModules(player);
    }

    /**
     * Opens the main menu.
     * @param {import("@minecraft/server").Player} player
     */
    showMainMenu(player) {
        return ui.openMain(player);
    }

    /** @param {import("@minecraft/server").Player} player */
    showSettingsMenu(player) {
        return ui.openSettings(player);
    }

    /** Grant and revoke share one screen (world owner only). @param {import("@minecraft/server").Player} player */
    grantPermission(player) {
        return ui.openAccess(player);
    }

    /** @param {import("@minecraft/server").Player} player */
    revokePermission(player) {
        return ui.openAccess(player);
    }

    /** @param {import("@minecraft/server").Player} player */
    showChangelog(player) {
        return ui.openChangelog(player, 0);
    }

    /** @param {import("@minecraft/server").Player} player */
    showCredits(player) {
        return ui.openCredits(player);
    }

    /**
     * Opens the configuration screen of one module.
     * @param {import("@minecraft/server").Player} player
     * @param {Module} module
     */
    showModuleConfigMenu(player, module) {
        return ui.openModule(player, module.name);
    }

    /**
     * Applies a module's new state and settings (from the module screen), runs its
     * load / unload hooks, tells the player and saves.
     * @param {import("@minecraft/server").Player} player
     * @param {Module} module
     * @param {boolean} isNowEnabled
     * @param {Record<string, any>} newValues setting key -> value
     * @param {boolean} [quiet] no sound for the on / off message (the menu's button already clicked)
     */
    applyModuleConfig(player, module, isNowEnabled, newValues, quiet = false) {
        const toggleMessage = (message, on) => (quiet ? player.sendMessage(`§8[§eEssential++§8] ${message}`) : CTsAPI.msg.sendActionMessage(player, message, on));
        const wasEnabled = module.isEnabled;
        let settingsChanged = false;
        for (const key of Object.keys(module.settings)) {
            if (!(key in newValues)) continue;
            const def = module.settings[key];
            let val = newValues[key];
            if (def?.type === "slider") val = Number(val);
            else if (def?.type === "toggle") val = val === true;
            else if (def?.type === "textField") val = String(val ?? "");
            else if (def?.type === "dropdown") val = Number(val);

            if (module[key] !== val) {
                module[key] = val;
                settingsChanged = true;
            }
        }

        module.isEnabled = isNowEnabled;

        if (!wasEnabled && isNowEnabled) {
            // Was OFF, is now ON -> Load
            try {
                module.onLoad();
            } catch (e) {
                console.error(`[Essential++] Error during onLoad for module '${module.name}': ${e}`);
            }
            toggleMessage(`§7Module §b${module.name} §7is now §aenabled§7.`, true);
        } else if (wasEnabled && !isNowEnabled) {
            // Was ON, is now OFF -> Unload
            try {
                module.onUnload();
            } catch (e) {
                console.error(`[Essential++] Error during onUnload for module '${module.name}': ${e}`);
            }
            toggleMessage(`§7Module §b${module.name} §7is now §cdisabled§7.`, false);
        } else if (isNowEnabled && settingsChanged) {
            // Was ON, is still ON, but settings changed -> Reload
            try {
                module.onUnload();
                module.onLoad();
            } catch (e) {
                console.error(`[Essential++] Error during settings-change reload for module '${module.name}': ${e}`);
            }
            CTsAPI.msg.sendSuccessMessage(player, `§7Settings reloaded for §b${module.name}§7.`);
        } else if (settingsChanged) {
            // Was OFF, is still OFF, but settings changed -> Just notify
            CTsAPI.msg.sendSuccessMessage(player, `§7Settings saved for §b${module.name}§7.`);
        }

        this.saveSettings();
    }
}

class PerformanceModeModule extends Module {
    constructor() {
        super(
            "Performance Mode",
            "Automatically disables heavy features when server is lagging.",
            "Monitors server TPS and toggles modules marked as 'heavy' to improve performance.",
            false,
            "textures/ui/Ping_Green.png",
        );
        this.lagThreshold = 15.0; // TPS below which lag is detected
        this.recoveryThreshold = 17.5; // TPS above which server is considered stable
        this.isLagging = false;

        this.originallyEnabledHeavyModules = new Set(); // Stores names of modules that were enabled and heavy when lag started.
    }

    tick() {
        if (!this.isEnabled) return;
        if (system.currentTick % 20 !== 0) return; // Check every second (20 ticks)
        const tps = moduleManager.currentTps;

        if (!this.isLagging && tps < this.lagThreshold) {
            if (tps < 1) return;
            this.isLagging = true;
            CTsAPI.msg.broadcastMessage("§cHigh latency detected. §7Temporarily pausing features to stabilize.", "error");
            for (const module of moduleManager.modules.values()) {
                if (module.isHeavy && module !== this && module.isEnabled) {
                    this.originallyEnabledHeavyModules.add(module.name);
                    module.isEnabled = false;
                }
            }
        } else if (this.isLagging && tps > this.recoveryThreshold) {
            this.isLagging = false;
            CTsAPI.msg.broadcastMessage("§aPerformance stabilized. §7Restoring features.", "success");
            for (const moduleName of this.originallyEnabledHeavyModules) {
                const module = moduleManager.modules.get(moduleName);
                if (module) {
                    module.isEnabled = true;
                }
            }
            this.originallyEnabledHeavyModules.clear();
        }
    }
}

const moduleManager = new ModuleManager();
const ui = createEssentialUI(moduleManager, { changelog });
// moduleManager.registerModule(new PerformanceModeModule());

world.afterEvents.worldLoad.subscribe(() => {
    system.run(() => {
        moduleManager.loadAndApplySettings();
    });
});

system.beforeEvents.startup.subscribe((event) => {
    const { customCommandRegistry } = event;

    const essentialCommand = {
        name: "es:config",
        description: "Opens the main configuration menu for Essential++.",
        cheatsRequired: false,
        permissionLevel: CommandPermissionLevel.Any,
    };

    const essentialCallback = (origin, args) => {
        const player = origin.sourceEntity;
        let owner = world.getDynamicProperty("owner");
        system.run(() => {
            if (player.id != owner && !player.hasTag("essential++:config_access")) {
                CTsAPI.msg.sendErrorMessage(player, "§cAccess Denied. §7You do not have permission to view this menu.");
                return;
            }
            if (player && player.typeId === "minecraft:player") {
                moduleManager.showMainMenuCommand(player);
            } else {
                console.warn("The /es:config command can only be run by a player.");
            }
        });
    };

    try {
        customCommandRegistry.registerCommand(essentialCommand, essentialCallback);
    } catch (warn) {
        console.warn("[Essential++] Failed to register '/es:config' command.", warn);
    }

    const pvpCommand = {
        name: "es:pvp",
        description: "Toggles your Player vs. Player status.",
        permissionLevel: CommandPermissionLevel.Any,
        cheatsRequired: false,
    };

    const pvpCallback = (origin) => {
        const player = origin.sourceEntity;
        if (player?.typeId === "minecraft:player") {
            const pvpModule = moduleManager.modules.get("PvP");
            if (pvpModule?.isEnabled) {
                system.run(() => pvpModule.togglePvp(player));
            } else {
                system.run(() => {
                    CTsAPI.msg.sendErrorMessage(player, `§cAction Blocked. §7The §bPvP Module §7is currently disabled.`);
                });
            }
        }
    };

    try {
        customCommandRegistry.registerCommand(pvpCommand, pvpCallback);
    } catch (warn) {
        console.warn("[Essential++] Failed to register '/es:pvp' command.", warn);
    }

    // Homes Commands
    const setHomeCommand = {
        name: "es:sethome",
        description: "Sets a home at your current location.",
        permissionLevel: CommandPermissionLevel.Any,
        mandatoryParameters: [
            {
                name: "homeName",
                type: CustomCommandParamType.String,
            },
        ],
        cheatsRequired: false,
    };

    const setHomeCallback = (origin, homeName) => {
        const player = origin.sourceEntity;
        if (player?.typeId === "minecraft:player") {
            const homesModule = moduleManager.modules.get("Homes");
            if (homesModule?.isEnabled) {
                system.run(() => homesModule.setHome(player, homeName));
            } else {
                system.run(() => {
                    CTsAPI.msg.sendErrorMessage(player, "§7The §bHomes module §7is currently §cdisabled§7.");
                });
            }
        }
    };

    const homeCommand = {
        name: "es:home",
        description: "Teleports you to one of your saved homes.",
        permissionLevel: CommandPermissionLevel.Any,
        optionalParameters: [
            {
                name: "homeName",
                type: CustomCommandParamType.String,
            },
        ],
        cheatsRequired: false,
    };

    const homeCallback = (origin, homeName) => {
        const player = origin.sourceEntity;
        if (player?.typeId === "minecraft:player") {
            const homesModule = moduleManager.modules.get("Homes");
            if (homesModule?.isEnabled) {
                system.run(() => {
                    if (homeName) {
                        homesModule.teleportToHome(player, homeName);
                    } else {
                        homesModule.listHomes(player);
                    }
                });
            } else {
                system.run(() => {
                    CTsAPI.msg.sendErrorMessage(player, "§7The §bHomes module §7is currently §cdisabled§7.");
                });
            }
        }
    };

    const delHomeCommand = {
        name: "es:delhome",
        description: "Deletes one of your saved homes.",
        permissionLevel: CommandPermissionLevel.Any,
        cheatsRequired: false,
        mandatoryParameters: [{ name: "homeName", type: CustomCommandParamType.String }],
    };

    const delHomeCallback = (origin, homeName) => {
        const player = origin.sourceEntity;
        if (player?.typeId === "minecraft:player") {
            const homesModule = moduleManager.modules.get("Homes");
            if (homesModule?.isEnabled) {
                system.run(() => homesModule.deleteHome(player, homeName));
            } else {
                system.run(() => {
                    CTsAPI.msg.sendErrorMessage(player, "§7The §bHomes module §7is currently §cdisabled§7.");
                });
            }
        }
    };

    try {
        customCommandRegistry.registerCommand(setHomeCommand, setHomeCallback);
    } catch (e) {
        console.warn("[Essential++] Failed to register '/es:sethome' command.", e);
    }

    try {
        customCommandRegistry.registerCommand(homeCommand, homeCallback);
    } catch (e) {
        console.warn("[Essential++] Failed to register '/es:home' command.", e);
    }

    try {
        customCommandRegistry.registerCommand(delHomeCommand, delHomeCallback);
    } catch (e) {
        console.warn("[Essential++] Failed to register '/es:delhome' command.", e);
    }
    const changelogCommand = {
        name: "es:changelog",
        description: "Shows the changelog for Essential++.",
        permissionLevel: CommandPermissionLevel.Any,
        cheatsRequired: false,
    };

    try {
        customCommandRegistry.registerCommand(changelogCommand, (origin) => {
            const player = origin.sourceEntity;
            if (player?.typeId === "minecraft:player") {
                system.run(() => moduleManager.showChangelog(player));
            }
        });
    } catch (e) {
        console.warn("[Essential++] Failed to register '/es:changelog' command.", e);
    }
});

export { Module, moduleManager };
