/**
 * DEV-TOOLS (ADR-0022): the flow map's screen. Every step of the onboarding
 * and both meetings, in order, with its words, its questions and their tags,
 * and what the user enters; a preview of each faith preference; Copy and Save
 * as Markdown; and "Jump here" into a scratch run. Temporary.
 */
import { ArrowLeft, Copy, Footprints, Save } from "lucide";
import type { Client } from "../data/client.ts";
import { TRADITIONS } from "../screens/questions.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { flowMap, flowMarkdown, previews, type FlowStep, type Preview } from "./flow-map.ts";
import { jumpHere } from "./scratch.ts";
import type { Prompt } from "../logic/content.ts";

const tagLine = (p: Prompt) => h("span", { class: "dev-tags" }, p.tags.length === 0 ? "for everyone" : p.tags.map((t) => `@${t}`).join(" "));
const questionItem = (p: Prompt) => h("li", {}, p.text, " ", h("span", { class: "entry-detail" }, `(${p.bucket}) `), tagLine(p));

export async function renderFlowMap(root: HTMLElement, client: Client, onBack: () => void, message: string | null = null, chosenAt = 0): Promise<void> {
  const options = previews(TRADITIONS);
  let chosen = chosenAt;
  const problem = note();
  problem.say(message);
  const select = h("select", { "aria-label": "Questions for" }, options.map((o, i) => h("option", { value: String(i), selected: i === chosen }, o.label)));
  const sections = h("div", { class: "dev-flow-sections" });
  const preview = (): Preview => options[chosen]!.preview;
  const markdown = () => flowMarkdown(flowMap(preview()), options[chosen]!.label);

  const stepCard = (step: FlowStep, n: number) => {
    const said = note();
    return h(
      "article",
      { class: "dev-flow-step" },
      h(
        "header",
        { class: "plan-item" },
        h("h3", {}, `${n}. ${step.name}`, h("span", { class: "entry-detail" }, ` ${step.day === null ? "" : step.day === 1 ? "Day one · " : "Day two · "}${step.step}`)),
        button("Jump here", async () => {
          let why: string | null;
          try {
            why = await jumpHere(root, client, step, preview(), onBack);
          } catch (error) {
            why = String(error);
          }
          // A jump that failed halfway may have cleared the screen: draw the map again, saying why.
          if (why && !root.contains(sections)) await renderFlowMap(root, client, onBack, why, chosen);
          else said.say(why);
        }, { icon: Footprints, className: "button quiet" }),
      ),
      step.script.length > 0 ? h("blockquote", { class: "dev-script" }, step.script.map((line) => h("p", {}, line))) : null,
      step.questions.length > 0 ? h("ul", { class: "dev-questions" }, step.questions.map(questionItem)) : null,
      step.pool
        ? h("details", {}, h("summary", {}, `Drawn at random from ${step.pool.length} questions`), h("ul", { class: "dev-questions" }, step.pool.map(questionItem)))
        : null,
      h("p", { class: "quiet" }, `Enters: ${step.enters}`),
      said.element,
    );
  };

  const draw = () =>
    fill(
      sections,
      flowMap(preview()).map((section) => h("section", { class: "dev-flow-section" }, h("h2", {}, section.title), section.steps.map((s, i) => stepCard(s, i + 1)))),
    );
  select.addEventListener("change", () => {
    chosen = Number(select.value);
    draw();
  });

  const copy = button("Copy as Markdown", async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      problem.say("Copied.");
    } catch (error) {
      problem.say(`It couldn't be copied (${String(error)}). Save it instead.`);
    }
  }, { icon: Copy, className: "button quiet" });
  const save = button("Save as Markdown", async () => {
    try {
      const saved = await client.devSaveFlowMap(markdown());
      problem.say(saved ? `Saved to ${saved}` : null);
    } catch (error) {
      problem.say(String(error));
    }
  }, { icon: Save, className: "button quiet" });

  draw();
  root.replaceChildren(
    h(
      "main",
      { class: "dev-flow" },
      h(
        "header",
        { class: "top" },
        h("h1", {}, "Flow map"),
        h("nav", { class: "tools" }, copy, save, button("Back", () => onBack(), { icon: ArrowLeft, className: "button quiet" })),
      ),
      h("label", { class: "field" }, "Questions for ", select),
      problem.element,
      sections,
    ),
  );
}
