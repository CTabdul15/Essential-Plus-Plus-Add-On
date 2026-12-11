import { system, world } from "@minecraft/server";
import { ActionFormData, FormCancelationReason, ModalFormData } from "@minecraft/server-ui";
import { clip, fit, padBytes, plain, upper } from "./text.js";

export const accessTag = "essential++:config_access";
export const giveMenuKey = "essential++:give_menu_on_join";

const screenTag = (n) => "§c§u§x" + String(n).padStart(3, "0").replace(/\d/g, (d) => `§${d}`) + "§r";
const mainTags = { owner: screenTag(0), user: screenTag(1), guest: screenTag(2) };
const creditsTag = screenTag(3);
const changelogTag = "§c§u§x§d§c§r";
const modulesTag = "§c§u§x§d§m§r";
const modalTag = "§e§s§m§r";
const tabbedTag = "§c§u§x§d§s§r";
const cardsTag = "§c§u§x§d§e§r";
const cardCode = "§c§d§r";
const cardWidths = [48, 16, 24];
const tableRowCode = "§t§b§r";
const tableButtonCode = "§q§b§r";
const selectedCode = "§k§a§r";
const columnWidths = [60, 24, 24, 24];
const bannerCode = "§b§n§r";
const stateCodes = { green: "§k§a§r", red: "§k§c§r" };
const progressParts = { 16: "§j§0§r", 8: "§j§1§r", 4: "§j§2§r", 2: "§j§3§r", 1: "§j§4§r" };
const modulesPerPage = 6;
const rowTextWidth = 175;
const changeKinds = {
	add: { label: "Added", color: "§a" },
	remove: { label: "Removed", color: "§c" },
	fix: { label: "Fixed", color: "§e" },
	change: { label: "Changed", color: "§b" },
};
const icons = {
	modules: "textures/ui/automation_glyph_color",
	settings: "textures/ui/settings_glyph_color_2x",
	changelog: "textures/ui/blue_info_glyph",
	credits: "textures/ui/icon_book_writable",
	stats: "textures/items/book_writable",
	achievements: "textures/items/diamond",
};

const isOwner = (player) => player.id === world.getDynamicProperty("owner");
export const hasAccess = (player) => isOwner(player) || player.hasTag(accessTag);
function ensureOwner(player) {
	if (!world.getDynamicProperty("owner")) world.setDynamicProperty("owner", player.id);
}
const iconPath = (t) => (typeof t === "string" && t ? t.replace(/\.(png|tga|jpg)$/i, "") : icons.modules);
const arrow = (enabled) => (enabled ? "on" : "off");

function progressCodes(percent) {
	const steps = Math.max(0, Math.min(20, Math.round(Number(percent) / 5) || 0));
	return [16, 8, 4, 2, 1]
		.filter((n) => steps & n)
		.map((n) => progressParts[n])
		.join("");
}

function changeOf(item) {
	if (typeof item === "string") return { ...changeKinds.add, title: item, sub: [] };
	const kind = changeKinds[item?.type] ?? changeKinds.add;
	return { ...kind, title: String(item?.title ?? ""), sub: Array.isArray(item?.sub) ? item.sub.map(String) : [] };
}

async function show(player, form) {
	for (let attempt = 0; ; attempt++) {
		const response = await form.show(player);
		const busy = response.canceled && response.cancelationReason === FormCancelationReason.UserBusy;
		if (!busy || attempt >= 20 || !player.isValid) return response;
		await system.waitTicks(5);
	}
}
const closed = (r) => r.canceled && r.cancelationReason !== FormCancelationReason.UserBusy;

function opts(o) {
	const out = {};
	for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") out[k] = v;
	return out;
}

class InputForm {
	constructor(title) {
		this.form = new ModalFormData().title(modalTag + upper(title));
		this.count = 0;
		this.inputs = [];
	}
	label(text) {
		this.form.label(text);
		this.count++;
		return this;
	}
	header(text) {
		this.form.header(text);
		this.count++;
		return this;
	}
	divider() {
		this.form.divider();
		this.count++;
		return this;
	}
	add(id, build) {
		build(this.form);
		this.inputs.push({ id, at: this.count++ });
		return this;
	}
	submit(text) {
		this.form.submitButton(text);
		return this;
	}
	values(response) {
		const raw = response.formValues ?? [];
		const perElement = raw.length >= this.count;
		const out = {};
		this.inputs.forEach((input, n) => (out[input.id] = raw[perElement ? input.at : n]));
		return out;
	}
}

export async function showInput(player, title, build, submit = "Save") {
	const f = new InputForm(title);
	build(f, opts);
	f.submit(submit);
	const r = await show(player, f.form);
	if (r.canceled) return undefined;
	return f.values(r);
}

export async function showPagedText(player, pages, page = 0, back) {
	if (!pages.length) return back?.();
	const i = Math.max(0, Math.min(pages.length - 1, page));
	const entry = pages[i];
	const form = new ActionFormData()
		.title(changelogTag + "§r" + upper(entry.title))
		.button(arrow(i > 0))
		.label(`${bannerCode}§r${upper(entry.title)}`)
		.label(`${bannerCode}§7${i + 1}/${pages.length}`)
		.button(arrow(i < pages.length - 1));
	(entry.sections ?? []).forEach((section, k) => {
		if (k > 0) form.divider();
		form.header(`§r${upper(section.header)}`);
		for (const line of section.lines) form.label(line);
	});
	const r = await show(player, form);
	if (closed(r)) return back?.();
	if (r.canceled) return;
	if (r.selection === 0) return showPagedText(player, pages, i - 1, back);
	if (r.selection === 1) return showPagedText(player, pages, i + 1, back);
}

const tableText = (code, cols) => code + columnWidths.map((width, i) => padBytes(cols[i] ?? "", width)).join("");
const pick = (letters, value) => letters[Math.max(0, Math.min(letters.length - 1, Math.floor(Number(value) || 0)))];
const cardText = (card) => cardCode + `§z§${pick("abcdefgh", card.accent)}§y§${pick("nxy", card.icons)}§w§${pick("pqrstu", card.runes)}` + [upper(card.name), card.top, card.bottom].map((text, i) => padBytes(text ?? "", cardWidths[i])).join("") + String(card.sub ?? "").replaceAll("~", "");

export async function showTabbed(player, view) {
	const form = new ActionFormData().title((view.cards ? cardsTag : tabbedTag) + "§r" + upper(view.title));
	for (let i = 0; i < 4; i++) {
		const name = view.tabs[i];
		form.button(name ? (i === view.tab ? selectedCode : "") + "§r" + upper(name) : "none");
	}
	const pageArrow = (enabled) => (enabled === undefined ? "none" : arrow(enabled));
	form.button(pageArrow(view.prev))
		.label(`${bannerCode}§r${upper(view.left)}`)
		.label(`${bannerCode}§7${view.right ?? ""}`)
		.button(pageArrow(view.next));
	const buttons = [];
	for (const row of view.rows) {
		if (row.header !== undefined) form.header(`§r${upper(row.header)}`);
		else if (row.line !== undefined) form.label(row.line);
		else if (row.cols) form.label(tableText(tableRowCode, row.cols));
		else if (row.button) {
			form.button(tableText(tableButtonCode, row.button));
			buttons.push(row.id);
		} else if (row.card) {
			form.button(cardText(row.card), row.card.icon || undefined);
			buttons.push(row.id);
		} else if (row.divider) form.divider();
	}
	const r = await show(player, form);
	if (closed(r)) return { type: "closed" };
	if (r.canceled || r.selection === undefined) return undefined;
	if (r.selection < 4) return { type: "tab", index: r.selection };
	if (r.selection === 4) return { type: "prev" };
	if (r.selection === 5) return { type: "next" };
	return { type: "row", id: buttons[r.selection - 6] };
}

export function createEssentialUI(manager, { changelog }) {
	const version = changelog[0]?.version ?? "";
	const moduleMatches = (m, needle) => [m.name, m.description, m.tooltip].some((text) => plain(String(text ?? "")).toLowerCase().includes(needle));
	const sortedModules = () => [...manager.modules.values()].sort((a, b) => a.name.localeCompare(b.name));
	const enabledCount = () => [...manager.modules.values()].filter((m) => m.isEnabled).length;
	const denied = (player) => CTsAPI.msg.sendErrorMessage(player, "§cAccess Denied. §7You do not have permission to view this menu.");

	async function openMain(player) {
		ensureOwner(player);
		const kind = isOwner(player) ? "owner" : hasAccess(player) ? "user" : "guest";
		const total = manager.modules.size;
		const on = enabledCount();
		const tps = manager.currentTps;
		const tpsColor = tps >= 18 ? "§a" : tps >= 14 ? "§e" : "§c";
		const form = new ActionFormData()
			.title(mainTags[kind] + "§r" + upper("Essential++"))
			.label(`§r${upper(`Essential++ §7${version}`)}`)
			.header(`§7TPS ${tpsColor}${tps.toFixed(1)}§7  -  ${player.name}`)
			.button(`§r${upper("Modules")}`, icons.modules)
			.header(`§7${on}/${total} enabled`)
			.header(progressCodes(total ? Math.round((on / total) * 100) : 0))
			.button(`§r${upper("Settings")}`, icons.settings)
			.header("§7General options")
			.button(`§r${upper("Changelog")}`, icons.changelog)
			.header(`§7Latest ${version}`)
			.button(`§r${upper("Credits")}`, icons.credits)
			.header("§7Who made this")
			.button(`§r${upper("Stats")}`, icons.stats)
			.header("§7Blocks, mobs, items")
			.button(`§r${upper("Achievements")}`, icons.achievements)
			.header(achievementsLine(player));
		if (kind === "owner") form.button(`§r${upper("Manage access")}`);
		if (kind === "guest") form.header("§7No access? /tag <name> add essential++:config_access");
		const r = await show(player, form);
		if (r.canceled) return;
		const back = () => openMain(player);
		switch (r.selection) {
			case 0:
			case 1:
				if (kind === "guest") {
					CTsAPI.msg.sendErrorMessage(player, "§cAccess Denied. §7Ask the world owner for config access.");
					return openMain(player);
				}
				return r.selection === 0 ? openModules(player, back) : openSettings(player, back);
			case 2:
				return openChangelog(player, 0, back);
			case 3:
				return openCredits(player, back);
			case 4:
				return openFeature(player, "Stats", back);
			case 5:
				return openFeature(player, "Achievements", back);
			case 6:
				return openAccess(player, back);
		}
	}

	function achievementsLine(player) {
		const module = manager.modules.get("Achievements");
		if (!module?.isEnabled || typeof module.summary !== "function") return "§7Goals and rewards";
		const { done, total } = module.summary(player);
		return `§7${done}/${total} unlocked`;
	}

	function openFeature(player, name, back) {
		const module = manager.modules.get(name);
		if (!module?.isEnabled || typeof module.openScreen !== "function") {
			CTsAPI.msg.sendErrorMessage(player, `§7The §b${name} §7module is currently §cdisabled§7.`);
			return back?.();
		}
		return module.openScreen(player, back);
	}

	async function openModules(player, back, page = 0, query = "") {
		ensureOwner(player);
		if (!hasAccess(player)) return denied(player);
		const needle = query.trim().toLowerCase();
		const mods = sortedModules().filter((m) => !needle || moduleMatches(m, needle));
		const pages = Math.max(1, Math.ceil(mods.length / modulesPerPage));
		const p = Math.max(0, Math.min(pages - 1, page));
		const onPage = mods.slice(p * modulesPerPage, (p + 1) * modulesPerPage);
		const heading = needle ? upper(`"${clip(query.trim(), 12)}"`) : upper("Modules");
		const form = new ActionFormData()
			.title(modulesTag + "§r" + upper("Modules"))
			.button(arrow(p > 0))
			.button(`${bannerCode}§r${heading}`)
			.label(`${bannerCode}§7${needle ? `${mods.length} found` : `${p + 1}/${pages}`}`)
			.button(arrow(p < pages - 1));
		for (const m of onPage) {
			const tooltip = m.isHeavy ? `${plain(m.tooltip)} (performance heavy)` : plain(m.tooltip);
			form.button(`${m.isEnabled ? stateCodes.green : ""}§r${upper(fit(m.name, rowTextWidth))}`, iconPath(m.texture))
				.label(`§7${fit(m.description, rowTextWidth, "minecraft")}`)
				.label(`§f${clip(tooltip, 300)}`)
				.button(m.isEnabled ? `${stateCodes.green}§rON` : `${stateCodes.red}§rOFF`)
				.button("§r");
		}
		const r = await show(player, form);
		if (closed(r)) return back?.();
		if (r.canceled) return;
		const same = () => openModules(player, back, p, query);
		if (r.selection === 0) return openModules(player, back, p - 1, query);
		if (r.selection === 1) return searchModules(player, back, query);
		if (r.selection === 2) return openModules(player, back, p + 1, query);
		const m = onPage[Math.floor((r.selection - 3) / 3)];
		if (!m) return same();
		if ((r.selection - 3) % 3 === 1) {
			manager.applyModuleConfig(player, m, !m.isEnabled, {}, true);
			return same();
		}
		return openModule(player, m.name, same);
	}

	async function searchModules(player, back, query) {
		const f = new InputForm("Search Modules")
			.label("§7Finds modules by name or description. Leave it empty to show all modules.")
			.add("query", (form) => form.textField("Search", "e.g. durability", { defaultValue: query }));
		f.submit("Search");
		const r = await show(player, f.form);
		if (r.canceled) return openModules(player, back, 0, query);
		const text = String(f.values(r).query ?? "");
		const needle = text.trim().toLowerCase();
		if (needle && !sortedModules().some((m) => moduleMatches(m, needle))) {
			CTsAPI.msg.sendErrorMessage(player, `§7No module matches §b${clip(text.trim(), 30)}§7.`);
			return openModules(player, back, 0, query);
		}
		return openModules(player, back, 0, text);
	}

	async function openModule(player, name, back) {
		ensureOwner(player);
		if (!hasAccess(player)) return denied(player);
		const m = manager.modules.get(name);
		if (!m) return CTsAPI.msg.sendErrorMessage(player, `§7Module §b${name} §7was not found.`);
		const f = new InputForm(m.name);
		if (m.description) f.label(`§7${m.description}`);
		f.add("enabled", (form) => form.toggle("Enabled", opts({ defaultValue: m.isEnabled === true, tooltip: m.tooltip })));
		const keys = Object.keys(m.settings ?? {});
		const used = [];
		if (keys.length) f.divider().header("Settings");
		for (const key of keys) {
			const s = m.settings[key];
			const label = s.label ?? key;
			const v = m[key];
			const id = `s.${key}`;
			switch (s.type) {
				case "toggle":
					f.add(id, (form) => form.toggle(label, opts({ defaultValue: v === true, tooltip: s.tooltip })));
					break;
				case "slider": {
					const value = Math.min(s.max, Math.max(s.min, Math.round(Number(v) || s.min)));
					f.add(id, (form) => form.slider(label, s.min, s.max, opts({ valueStep: Math.max(1, Math.round(s.step ?? 1)), defaultValue: value, tooltip: s.tooltip })));
					break;
				}
				case "dropdown": {
					const index = Math.min(s.options.length - 1, Math.max(0, Number(v) || 0));
					f.add(id, (form) => form.dropdown(label, s.options.map(String), opts({ defaultValueIndex: index, tooltip: s.tooltip })));
					break;
				}
				case "textField":
					f.add(id, (form) => form.textField(label, s.placeholder ?? "", opts({ defaultValue: String(v ?? ""), tooltip: s.tooltip })));
					break;
				default:
					continue;
			}
			used.push(key);
		}
		f.submit("Save");
		const r = await show(player, f.form);
		if (closed(r)) return back?.();
		if (r.canceled) return;
		const values = f.values(r);
		const settings = {};
		for (const key of used) settings[key] = values[`s.${key}`];
		manager.applyModuleConfig(player, m, values.enabled === true, settings);
		return back?.();
	}

	async function openSettings(player, back) {
		ensureOwner(player);
		if (!hasAccess(player)) return denied(player);
		const f = new InputForm("Settings").label("§7General options for Essential++.");
		f.add("giveMenu", (form) =>
			form.toggle("Give menu item on join", { defaultValue: world.getDynamicProperty(giveMenuKey) !== false, tooltip: "Players get the Essential++ menu item the first time they join." })
		);
		f.submit("Save");
		const r = await show(player, f.form);
		if (closed(r)) return back?.();
		if (r.canceled) return;
		world.setDynamicProperty(giveMenuKey, f.values(r).giveMenu === true);
		CTsAPI.msg.sendSuccessMessage(player, "§7Settings saved.");
		return back?.();
	}

	async function openAccess(player, back) {
		ensureOwner(player);
		if (!isOwner(player)) return CTsAPI.msg.sendErrorMessage(player, "§cOnly the world owner can manage access.");
		const others = world.getAllPlayers().filter((p) => p.id !== player.id);
		const f = new InputForm("Config access");
		if (!others.length) {
			f.label("§7No other players online.").submit("Back");
			const r = await show(player, f.form);
			if (!r.canceled || closed(r)) return back?.();
			return;
		}
		f.label("§7Players switched on can open the config menus.");
		for (const p of others) f.add(p.id, (form) => form.toggle(p.name, { defaultValue: p.hasTag(accessTag) }));
		f.submit("Save");
		const r = await show(player, f.form);
		if (closed(r)) return back?.();
		if (r.canceled) return;
		const values = f.values(r);
		for (const p of others) {
			if (!p.isValid) continue;
			const want = values[p.id] === true;
			const has = p.hasTag(accessTag);
			if (want && !has) {
				p.addTag(accessTag);
				CTsAPI.msg.sendSuccessMessage(player, `§7Access granted to §a${p.name}§7.`);
				CTsAPI.msg.sendSuccessMessage(p, `§a${player.name} §7granted you config access.`);
			} else if (!want && has) {
				p.removeTag(accessTag);
				CTsAPI.msg.sendInfoMessage(player, `§7Access revoked from §c${p.name}§7.`);
				player.playSound("note.bass", { volume: 1.0 });
				CTsAPI.msg.sendErrorMessage(p, `§cYour config access was revoked by §7${player.name}§c.`);
			}
		}
		return back?.();
	}

	async function openChangelog(player, v, back) {
		if (!changelog.length) return back?.();
		const i = Math.max(0, Math.min(changelog.length - 1, v));
		const entry = changelog[i];
		const form = new ActionFormData()
			.title(changelogTag + "§r" + upper("Changelog"))
			.button(arrow(i > 0))
			.label(`${bannerCode}§r${upper(i === 0 ? `${entry.version}  §a(latest)` : entry.version)}`)
			.label(`${bannerCode}§7${i + 1}/${changelog.length}`)
			.button(arrow(i < changelog.length - 1));
		(entry.items ?? []).forEach((raw, k) => {
			const c = changeOf(raw);
			if (k > 0) form.divider();
			form.header(`§r${upper(`${c.color}${c.label}  §f${c.title}`)}`);
			for (const line of c.sub) form.label(`§7${line}`);
		});
		const r = await show(player, form);
		if (closed(r)) return back?.();
		if (r.canceled) return;
		if (r.selection === 0) return openChangelog(player, i - 1, back);
		if (r.selection === 1) return openChangelog(player, i + 1, back);
	}

	async function openCredits(player, back) {
		const form = new ActionFormData()
			.title(creditsTag + "§r" + upper("Credits"))
			.label(`§r${upper("Essential++")}`)
			.header(`§7Version ${version}`)
			.label(`§r${upper("Developer")}`)
			.label(`§b${upper("CTabdul15")}`)
			.label(`§r${upper("Discord")}`)
			.label(`§9${upper("ctabdul15")}`)
			.label(`§r${upper("YouTube")}`)
			.label(`§c${upper("@ctabdul15")}`)
			.label(`§r${upper("Contributors")}`)
			.label(`§f${upper("Community members")}`)
			.label(`§r${upper("Thanks for using Essential++!")}`);
		const r = await show(player, form);
		if (closed(r)) return back?.();
	}

	return { openMain, openModules, openModule, openSettings, openAccess, openChangelog, openCredits };
}
