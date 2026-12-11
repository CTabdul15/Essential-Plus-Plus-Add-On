export const changelog = [
    {
        version: "v2.0.3",
        items: [
            {
                type: "add",
                title: "Durability Viewer",
                sub: [
                    "Your armor shows next to the hotbar with its durability: helmet and chestplate on the left, leggings and boots on the right.",
                    "The durability of the item in your hand shows above its hotbar slot.",
                    "Bows and crossbows in the hotbar show how many arrows you have (the red 0 can be turned off).",
                    "Numbers turn from green to yellow, orange and red as the item gets damaged. Can show uses left or percent.",
                    "Every part can be turned on or off in the module settings.",
                    "Enchanted armor shows a purple glint.",
                    "Hidden in Creative mode, where items don't wear out.",
                ],
            },
            {
                type: "add",
                title: "Offhand Slot",
                sub: [
                    "Like in Java Edition, a slot left of the hotbar shows the item in your offhand with its amount or durability.",
                    "Enchanted items in the offhand show a purple glint."
                ],
            },
            {
                type: "add",
                title: "Statistics Screen",
                sub: [
                    "Stats now has a Java-style statistics screen with the tabs General, Blocks, Items and Mobs. Open it from the new Stats tile in the menu or with /es:stats.",
                    "General: time played, time since last death, kills, deaths, damage dealt and taken, distance walked, sprinted, swum, flown and more, jumps, items used, picked up, dropped and broken.",
                    "Blocks: mined and placed per block. Items: used, picked up and dropped per item. Mobs: killed and killed by per mob.",
                    "Press the title row of a table to sort it by another column.",
                    "The top 10 leaderboards are now pages of the General tab.",
                ],
            },
            {
                type: "add",
                title: "Achievements",
                sub: [
                    "38 achievements for mining, combat, exploring and quests, with XP and item rewards. Open them from the new Achievements tile in the menu.",
                    "Open them with /es:achievements too. When rewards are turned off, they are hidden in the list.",
                    "A toast pops up at the top right when you unlock one, and chat tells everyone (both can be turned off).",
                    "Hard achievements are challenges: they get a purple \"Challenge Complete!\" toast and their own sound.",
                ],
            },
            {
                type: "add",
                title: "Villager Quests",
                sub: [
                    "Every village gets a Quest Master (a villager in a purple robe with a gold ! above its head) with 5 new quests each day: collect items, kill mobs, mine blocks or travel. It spawns naturally in villages, so a new one shows up when it dies. It sleeps in a bed at night like other villagers. A cured zombie Quest Master becomes a Quest Master again. Admins can place one with /es:questmaster.",
                    "The quests fit the villager's job (a farmer wants crops, a cleric wants you to fight undead) and change every day.",
                    "Finished quests are handed in at the Quest Master for emeralds and XP. Your quests also show in Achievements > Quests.",
                ],
            },
            {
                type: "add",
                title: "Weather & Time Lock",
                sub: [
                    "Lock the time (sunrise, day, noon, sunset, night, midnight or the current time) and the weather (clear, rain or thunder) in the module settings.",
                    "The world stays like that, also after sleeping or /time set. Turning a lock off lets time and weather run normally again.",
                ],
            },
            {
                type: "add",
                title: "Auto Eat",
                sub: [
                    "Eats food from your inventory when your hunger gets low, also in the middle of a fight.",
                    "Picks the food that fills you up without wasting it (or the most filling food), and can also eat when you are hurt and too hungry to heal.",
                    "Never eats food with side effects (rotten flesh, spider eyes, raw chicken, pufferfish, golden apples, chorus fruit, suspicious stew). /es:autoeat turns it off or on just for you.",
                ],
            },
            {
                type: "add",
                title: "Portal Calculator",
                sub: ["Craftable (obsidian and a compass). Shows the matching Nether coordinates in the Overworld and the matching Overworld coordinates in the Nether."],
            },
            {
                type: "add",
                title: "Biome Locator",
                sub: [
                    "Craftable (compass, empty maps and emeralds). Use it and search for a biome (the list filters while you type) to find the closest one.",
                    "While you hold it, it shows the distance and which way to go, or the biome you are in when there is no target. Sneak and use it to clear the target and search again.",
                    "Searches the loaded area around you and has a short cooldown.",
                ],
            },
            {
                type: "add",
                title: "Block Rotator",
                sub: ["Craftable wrench (iron and copper). Use it on a block to turn it (stairs, logs, observers, pumpkins, signs, rails, trapdoors and more), sneak and use it to flip stairs and slabs upside down."],
            },
            {
                type: "add",
                title: "Custom Enchants",
                sub: [
                    "Custom enchantments now come on enchanted books. Craft an Arcane Enchanting Table (like an enchanting table, but with crying obsidian) and use it with a book: it offers 3 books like vanilla, better ones with more bookshelves, for XP levels and lapis.",
                    "Sneak and use an anvil with an item to put a book on it. Two books with the same level make one of the next level (on the item or as books). Some enchantments can't be combined, like vanilla.",
                    "Sneak and use a grindstone with an item to remove custom enchantments and get some XP back.",
                    "Swords: Sweeping Edge (like Java), Poison, Frost and Wither Aspect. Axes: Cleaving. Swords and axes: Lifesteal, Beheading. Tools: Smelting, Telekinesis, Replenish (hoes), Wisdom (pickaxes).",
                    "Armor: Double Jump and Swiftness (boots), Leaping (leggings), Night Vision (helmet), Lifeline (chestplate). Any item: Soulbound (kept on death).",
                    "Admins: /es:enchants to turn any enchantment on or off, change its name, max level, rarity, items and conflicts, give books, or create new ones without code: effects on hit, arrow hit, kill, getting hit, jump, sneaking, mining or low health, extra jumps, bonus damage, XP, or Run Command on any of these triggers.",
                ],
            },
            {
                type: "fix",
                title: "Backpacks",
                sub: ["The first time you opened a backpack it sometimes showed a normal chest screen instead of the backpack screen."],
            },
            {
                type: "fix",
                title: "Healthbar",
                sub: ["With Show on Look off, healthbars showed above every mob nearby. Now they only show after damage (Show on Damage)."],
            },
            {
                type: "change",
                title: "Main Menu",
                sub: ["New Stats and Achievements tiles.", "The module list has a search button: find modules by name or description."],
            },
        ],
    },
    {
        version: "v2.0.2",
        items: [
            {
                type: "add",
                title: "New UI",
                sub: [
                    "Brand new look for the main menu, module list, changelog and credits.",
                    "Module list: turn modules on or off and open their settings right from the list, 6 modules per page.",
                    "Changelog: switch between versions with the arrows, headers are separated from the details.",
                    "The changelog can be scrolled with a controller.",
                    "Menus open much faster.",
                ],
            },
            {
                type: "add",
                title: "Backpacks",
                sub: [
                    "New Leather Backpack: craft it with leather, string and a chest. Hold it and use it to open it like a chest.",
                    "Sort and Sort Mode buttons right in the backpack screen (Name, Amount or Category) and an upgrade slot.",
                    "Craft a Backpack Template, turn it into an upgrade and put it into the upgrade slot: Copper (27 slots), Iron (36), Gold (45), Diamond (54) and Netherite (66 slots).",
                    "3D backpack model: put it in your offhand to wear it on your back.",
                    "Trash slot: items you drop in it are deleted when you put the backpack away (until then you can take them back).",
                    "Items keep everything (enchantments, names, durability) and the backpack keeps its items when you die.",
                    "Filter slot: put an item into it and every matching item in the backpack gets highlighted.",
                    "A backpack belongs to the first player who opens it, nobody else can open it (can be turned off).",
                    "When your inventory is full, items you walk over go into the backpack in your offhand.",
                    "Admins can use /es:backpackpurge <days> to delete the saved contents of backpacks nobody opened for that many days.",
                ],
            },
            {
                type: "add",
                title: "Quick Deposit",
                sub: [
                    "Sneak and use a chest, barrel or shulker box with an empty hand (or use /es:deposit) to move your items into nearby storage that already holds the same items.",
                    "Settings: radius, whether the hotbar is included and Deposit Everything (items no chest has yet go into the closest chest with free space).",
                ],
            },
            {
                type: "add",
                title: "Stats",
                sub: [
                    "Use /es:stats to see your playtime, kills, deaths, blocks mined and placed and the distance you traveled.",
                    "Leaderboards with the top 10 players of the world for every stat (use L1 / R1 or the arrows to switch pages).",
                    "Optional sidebar leaderboard for one stat that everyone can see (choose it in the settings).",
                ],
            },
            {
                type: "add",
                title: "Compass HUD",
                sub: [
                    "Hold a compass to see a compass bar at the top of the screen with markers for your gravestones, homes and waystones (public ones and your own), and the name and distance of the ones you are looking at.",
                    "Use /es:compass to hide or show it. Spawn and coordinates can be turned on in its settings.",
                ],
            },
            {
                type: "add",
                title: "Mob Stacking",
                sub: [
                    "Animals of the same kind that stand close together become one mob with a counter above it, killing it only kills one. Big farms lag much less.",
                    "Dropped items of the same kind are merged into one stack. Hostile mob stacking can be turned on in the settings.",
                ],
            },
            {
                type: "add",
                title: "Death Recap",
                sub: [
                    "When you die, chat shows what killed you, their weapon, distance and health left, and where you died.",
                    "Also lists the damage you took in the last 10 seconds grouped by source (can be turned off).",
                ],
            },
            {
                type: "add",
                title: "Lag Monitor",
                sub: [
                    "Operators can use /es:lag to see the loaded entities, the most common kinds and the chunks with the most entities.",
                    "Warns operators in chat when one chunk gets too many entities (the limit can be changed in the settings).",
                ],
            },
            {
                type: "add",
                title: "Chest Locking",
                sub: [
                    "Craft a Padlock and use it on a chest, barrel, shulker box, furnace, hopper or other container to lock it, use it again to unlock it.",
                    "Sneak and use the Padlock on your locked block (or use /es:lock) to choose trusted players. Doors, trapdoors and fence gates can be locked too.",
                    "Nobody else can open, break, blow up or empty a locked container with a hopper, or join it into a double chest. Operators can bypass locks (can be turned off).",
                    "Pistons move the lock together with the block, and hoppers or hopper minecarts moved under a locked container break.",
                ],
            },
            {
                type: "add",
                title: "Elevators",
                sub: [
                    "Craft Elevator blocks (wool and an ender pearl) and place them above each other: jump to go up, sneak to go down.",
                    "Carpets, slabs and other thin blocks on top of an Elevator don't stop it from working.",
                    "Sneak and use an Elevator while holding a block to disguise it as that block (like the new Sulfur Cube), sneak and use it with an empty hand to undo.",
                    "Blocks from other add-ons can be allowed as disguises in the Elevator settings.",
                ],
            },
            {
                type: "add",
                title: "Tome of Experience",
                sub: ["Craft a Tome of Experience (book, lapis and gold) to store your XP: use it to store all your XP, sneak and use it to get it back."],
            },
            {
                type: "add",
                title: "Chunk Loaders",
                sub: [
                    "Craft a Chunk Loader (obsidian, eyes of ender and a diamond block) to keep its chunk loaded, so farms keep running while you are away.",
                    "Use a Chunk Loader to show or hide the border of the chunks it keeps loaded. The loaded area can be set to 1, 2x2, 3x3 or 5x5 chunks in the settings.",
                    "Uses the Script API ticking areas, so it is not limited to the 10 areas of /tickingarea. Use /es:chunkloaders to see all of them. The number per player can be changed in the settings.",
                ],
            },
            {
                type: "add",
                title: "Durability Warning",
                sub: ["Warns you with a message and a sound when a held tool or worn armor piece is almost broken."],
            },
            {
                type: "add",
                title: "Spawn Overlay",
                sub: [
                    "Use /es:overlay to see the light level on the blocks around you (or turn on Show While Holding a Torch in its settings).",
                    "Red numbers show where mobs can spawn. The numbers are only visible to you and hide behind blocks.",
                ],
            },
            {
                type: "change",
                title: "Healthbar",
                sub: [
                    "The health indicator is now floating text instead of an extra entity, which is much lighter on performance.",
                    "New settings: Visible To (everyone, or only the player who looks at or hits the mob), Render Distance and Hide Behind Blocks.",
                ],
            },
            {
                type: "fix",
                title: "Dynamic Light",
                sub: ["Fixed a bug where the flashlight couldn't be enabled when Offhand Quick Move was disabled."],
            },
            {
                type: "fix",
                title: "Ore Highlight Ping",
                sub: ["Fixed highlights staying visible after the module was disabled or the world was reloaded."],
            },
            {
                type: "fix",
                title: "Waystones",
                sub: ["Public and Favorite can be turned off again, and the first color, log and icon option can be picked."],
            },
            {
                type: "fix",
                title: "Gravestone",
                sub: [
                    "Rebuilt how gravestones save and restore items, so items are no longer lost.",
                    "Items are only taken from you once they are safely stored. If no gravestone can be made, you keep them.",
                    "Restoring from /es:graves works from anywhere, also when the gravestone is far away.",
                    "Several deaths at the same spot no longer overwrite each other.",
                    "Other modules (Auto Pickup, Excavation) can no longer break gravestones.",
                    "The despawn timer only runs while the world is open.",
                    "Items with Curse of Vanishing are now removed on death.",
                ],
            },
            {
                type: "add",
                title: "Vibrant Visuals",
                sub: ["Added Vibrant Visuals support"],
            },
            {
                type: "fix",
                title: "Goggles",
                sub: ["Fixed a bug when googles wear worn the fake blocks wouldnt highlight properly."],
            },
            {
                type: "change",
                title: "Auto Tool Swap",
                sub: ["Changed the way the auto tool swap works, now it works properly on phone and other platforms."],
            }
        ]
    },
    {
        version: "v2.0.1",
        items: [
            {
                type: "add",
                title: "Auto Pickup",
                sub: ["Added support for more stacked blocks: pointed dripstone, sulfur spike, kelp, big dripleaf, twisting vines, weeping vines, and bamboo."],
            },
            {
                type: "add",
                title: "Excavation",
                sub: ["Added a toggle to allow excavation to work with any block type, not just the one that was mined."],
            },
            {
                type: "add",
                title: "Gravestone",
                sub: ["Gravestone can be mined now it takes 4s to mine it and it will give the items back to the player."],
            },
            {
                type: "fix",
                title: "Ore Highlight",
                sub: ["Fixed a bug where the module would still show highlights even when disabled."],
            },
        ],
    },
    {
        version: "v2.0.0",
        items: [
            {
                type: "add",
                title: "moved to version 2.0.0",
                sub: ["The saved module settings would reset due to the new way of saving settings, so you need to reconfigure your settings after updating."],
            },
            {
                type: "add",
                title: "Settings",
                sub: ["Added a way to disable giving the menu item on join for new players"],
            },
            {
                type: "change",
                title: "Fake Blocks",
                sub: ["When the Module is disabled the fake blocks behave like a regular blocks"],
            },
            {
                type: "change",
                title: "Gravestone Module Overhaul",
                sub: [
                    "Completely redone the Gravestone module to improve reliability and performance.",
                    "Items are now snapshotted and safely stored into structure files exactly when you die, preventing despawning or data loss from unloaded chunks.",
                    "Added the new `/es:graves` command, allowing players to view their active gravestones and remotely recover their items in emergencies.",
                    "Fixed 'LocationInUnloadedChunkError' bugs that would cause the gravestone creation to fail.",
                    "Added a 'Place on Highest Block' setting to allow players to choose whether gravestones spawn at the surface or at their exact death elevation.",
                ],
            },
            {
                type: "fix",
                title: "Bug Fixes",
                sub: [
                    "Fixed a bug where breaking a waystone without Silk Touch while AutoPickup is enabled would yield no item.",
                    "Fixed a bug where waystones could be lost if mined while the player's inventory is full.",
                    "Fixed a bug where you could dupe waystones with the Silk Touch enchantment",
                    "Fixed a module conflict where AIOTs would overwrite Area Hoe functionality globally.",
                    "AIOTs now correctly create grass paths in a radius only when sneaking, and normal right-clicks correctly trigger Area Hoe to till farmland.",
                ],
            },
        ],
    },
    {
        version: "v1.4.12",
        items: [
            {
                type: "fix",
                title: "Bug Fixes and Performance Improvements",
                sub: [
                    "Fixed a bug where quartz and redstone ores would not drop XP when mined with VeinMiner enabled.",
                    "Fixed a bug where items would not be restored to their original inventory and armor slots when recovering a gravestone.",
                ],
            },
        ],
    },
    {
        version: "v1.4.11",
        items: [
            {
                type: "fix",
                title: "Gravestone",
                sub: [
                    "Fixed a bug where gravestones spawn underground if there is water",
                    "Fixed a bug where gravestones would not spawn if the player died in the nether below y=0",
                ],
            },
            {
                type: "fix",
                title: "Vein Builder",
                sub: ["Vein Builder will works properly now"],
            },
            {
                type: "change",
                title: "Gravestone",
                sub: [
                    "Improved the error handling and fallback mechanism when gravestone creation fails. If the gravestone entity cannot be spawned, the system will now attempt to drop the player's items at a safe nearby location instead of just sending an error message. This ensures that players can still retrieve their items even if there are issues with gravestone creation.",
                ],
            },
            {
                type: "change",
                title: "AIOTs",
                sub: ["Removed the functionality that doesnt allow breaking with the tools in creative mode"],
            },
        ],
    },
    {
        version: "v1.4.10",
        items: [
            {
                type: "add",
                title: "PVP",
                sub: ["Added a new PVP module that allows players to enable/disable pvp for themselves"],
            },
            {
                type: "fix",
                title: "Gravestone",
                sub: ["Fixed a bug where gravestones would not spawn above fluids"],
            },
            {
                type: "add",
                title: "Gravestone",
                sub: ["Added a new gravestone style: No Head option", "added a menu when you break the gravestone in creative mode to destroy the gravestone and his data"],
            },
            {
                type: "fix",
                title: "AIOTs",
                sub: ["Fixed a bug where interacting with Item Frames with AIOTs would cause duping the item"],
            },
            {
                type: "remove",
                title: "Performance Mode",
                sub: ["Removed the performance mode module due to many bugs"],
            },
        ],
    },
    {
        version: "v1.4.9",
        items: [
            {
                type: "change",
                title: "Dynamic Light",
                sub: ["Offhand item switching no longer consumes the entire stack", "Durability loss disabled by default"],
            },
            {
                type: "change",
                title: "Gravestone",
                sub: ["Gravestones can no longer be destroyed", "Gravestone blocks can no longer be obtained"],
            },
            {
                type: "add",
                title: "Gravestone",
                sub: ["Added gravestone styles: Steve, CTabdul15, and Patrick"],
            },
            {
                type: "fix",
                title: "Bugs",
                sub: ["Fixed XP not being saved in gravestones", "Fixed Keep Inventory remaining active when the module is disabled"],
            },
        ],
    },
    {
        version: "v1.4.8",
        items: [
            {
                type: "add",
                title: "Sorter Modules",
                sub: ["Added a Sorter module that allows players to sort their inventory and chests by material tier, item name, or mod origin using a new Sorter item."],
            },
            {
                type: "add",
                title: "Sorter Item",
                sub: ["Introduced a new Sorter item that players can use to sort their inventory and chests by right-clicking on them while sneaking."],
            },
            {
                type: "add",
                title: "AIOTs",
                sub: ["Introduced AIOTs (copper, diamond, golden, iron, netherite, stone, and wooden)"],
            },
            {
                type: "add",
                title: "AIOTs Modules",
                sub: ["Added an AIOTs module to enable/disable the multi-tool functionality of AIOTs and to allow them to till soil when right-clicking."],
            },
            {
                type: "change",
                title: "Waystone Destructibility",
                sub: ["Updated existing waystone blocks to be destructible by all tool tiers."],
            },
            {
                type: "fix",
                title: "Excavation",
                sub: [
                    "Fixed a bug where silktouch would not applied",
                    "Fixed a bug where blocks with inventory (e.g., chests) would not drop items when excavated with silktouch enabled",
                ],
            },
            {
                type: "fix",
                title: "Player QoL Enhancements",
                sub: ["Enhanced player QoL scripts: auto-pickup and tool swapping functionalities."],
            },
            {
                type: "fix",
                title: "Vein Builder & Area Hoe",
                sub: ["Improved vein builder and area hoe modules to support other addons custom hoes"],
            },
            {
                type: "fix",
                title: "Dynamic Light",
                sub: ["Fixed a bug where the flashlight would not turn on"],
            },
        ],
    },
    {
        version: "v1.4.7:1",
        items: [
            {
                type: "fix",
                title: "Bugs",
                sub: [
                    "Fixed a bug where, when you have AutoPickup module enabled, the ore highlight module would not highlight ores when broken",
                    "Fixed a bug where when AutoPickup module is enabled, ores cant drop xp",
                ],
            },
            {
                type: "add",
                title: "Healthbar",
                sub: [
                    "Added an option to filter mobs by types (e.g., npc,armor_stand) to exclude/include them from showing healthbars",
                    "Added an option which allows the owner disable custom entity healthbar",
                ],
            },
        ],
    },
    {
        version: "v1.4.7",
        items: [
            {
                type: "add",
                title: "Waystones",
                sub: [
                    "Introduced new waystone blocks: waystone_purpur, waystone_red_nether_brick, and waystone_sandstone with customizable rune colors and properties. + Recipes for crafting waystones using various materials.",
                ],
            },
            {
                type: "add",
                title: "New Items",
                sub: ["Add warpstone and unbound scroll items"],
            },
            {
                type: "add",
                title: "Waystone Icons",
                sub: ["Added new icons for waystones based on their location (Overworld, Nether, End, Village, etc.) to enhance visual identification."],
            },
            {
                type: "add",
                title: "Waystone Module",
                sub: ["Implemented a Waystone module to allow players to create and interact with waystones, including teleportation and customization features."],
            },
        ],
    },
    {
        version: "v1.4.6",
        items: [
            { type: "change", title: "Silk Touch Spawner", sub: ["disable silk touch by default"] },
            { type: "fix", title: "Bugs", sub: ["Fixed a bug where the Dynamic Light module would not properly clean up light blocks when disabled"] },
        ],
    },
    {
        version: "v1.4.5",
        items: [
            { type: "add", title: "AnvilRepair", sub: ["Implement AnvilRepair module for repairing anvils with items"] },
            { type: "add", title: "WAILA", sub: ["Show the blocks or entities data on the actionbar when looking at them."] },
            { type: "add", title: "Netherite Helmet with Light", sub: ["Created a new item: Netherite Helmet with Light."] },
            {
                type: "add",
                title: "Helmet Light Recipes",
                sub: ["Added recipes for crafting helmets with light using various materials: Chain, Copper, Diamond, Gold, Iron, Leather, and Netherite."],
            },
            { type: "add", title: "Flashlight", sub: ["Implemented a flashlight item used in the crafting recipes."] },
            { type: "add", title: "Silk Touch Spawner", sub: ["Introduced a Silk Touch Spawner module to allow players to mine spawners with silk touch effect."] },
            { type: "add", title: "Double Door", sub: ["Added a Double Door module to enhance player interaction with double doors, including auto-close functionality."] },
            {
                type: "add",
                title: "Item Hologram",
                sub: ["Implemented an Item Hologram module to display item details above dropped items, with customizable formats and visibility settings."],
            },
        ],
    },
    {
        version: "v1.4.4",
        items: [
            { type: "add", title: "Menu Item", sub: ["Access Essential++ settings from the main menu"] },
            { type: "add", title: "Changelog UI", sub: ["View the changelog in a new in-game interface"] },
            { type: "add", title: "Permission System", sub: ["Manage permissions for Essential++ modules"] },
            { type: "change", title: "Messages", sub: ["Improved formatting and readability"] },
            { type: "change", title: "Textures", sub: ["Improved the model and texture for the Excavation hat"] },
        ],
    },
    {
        version: "v1.4.3",
        items: [
            { type: "add", title: "Excavation module", sub: ["Patterns: 2x2, 3x3, 5x5"] },
            { type: "add", title: "Excavation hat", sub: ["Better cave visibility"] },
            { type: "add", title: "Recipes", sub: ["Excavation hat", "Fake Blocks Goggles"] },
            { type: "add", title: "Tools", sub: ["Per-module 'use durability' option"] },
            { type: "add", title: "Changelog shown in UI" },
            { type: "change", title: "AutoPickup", sub: ["Improved module compatibility"] },
            { type: "change", title: "Dynamic Light", sub: ["Hat durability scales with distance"] },
            { type: "fix", title: "SleepVote", sub: ["Skip day during thunder"] },
            { type: "fix", title: "Ore highlight", sub: ["More reliable despawn"] },
        ],
    },
];
