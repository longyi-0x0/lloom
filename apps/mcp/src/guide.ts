import type { ToolObject } from "@lonyi/lloom-tools";
import project from "../../../skills/lloom/references/project.md";
import design from "../../../skills/lloom-design/references/design.md";
import composition from "../../../skills/lloom/references/composition.md";
import editing from "../../../skills/lloom-design/references/editing.md";
import verification from "../../../skills/lloom-design/references/verification.md";

const references = { project, design, composition, editing, verification };
const repository = "https://github.com/longyi-0x0/lloom";
const links = {
  repository,
  syntax: repository + "/tree/main/docs/syntax",
  examples: repository + "/tree/main/examples",
  skill: repository + "/blob/main/skills/lloom/SKILL.md",
};

export function guide({ topic }: ToolObject): ToolObject {
  if (topic !== undefined) {
    if (typeof topic !== "string" || !Object.hasOwn(references, topic)) throw new Error("Unknown guide topic.");
    return { ...links, topic, reference: references[topic as keyof typeof references] };
  }
  return {
    ...links,
    starterSource: `@gallery("Screens")
region TaskBoard "Release tasks" (640, 380) {
  layer Details {
    rect panel (372, 108, 244, 240) { fill: #ffffff radius: 16 }
    text heading (392, 146) "Review copy" { size: 20 weight: 700 color: #172b30 }
    text owner (392, 177) "Owner · Design" { size: 14 color: #4b6168 }
    text milestone (392, 201) "Milestone · Release" { size: 14 color: #4b6168 }
  }
  layer Header {
    text heading (24, 56) "Release tasks" { size: 32 weight: 700 color: #172b30 }
    text caption (24, 82) "2 tasks for the next release" { size: 15 color: #4b6168 }
  }
  layer Tasks {
    TaskCard review (24, 108, 328, 80) { title: "Review copy" status: "In review" }
    TaskCard preview (24, 200, 328, 80) { title: "Check previews" status: "To do" }
  }
  layer Background {
    rect canvas (0, 0, 640, 380) { fill: #edf3f2 }
  }
  default state Overview { Background Tasks Header }
  state Selected "Task selected" { Background Tasks Header Details }

  @setState("Selected")
  on press Tasks.review in Overview -> selectTask
  @setState("Overview")
  on press Tasks.review in Selected -> clearSelection
}

@gallery("Components")
region TaskCard "Task card" (328, 80) {
  prop title = "Task title"
  prop status = "To do"
  layer Content {
    rect surface (0, 0, 328, 80) { fill: #ffffff radius: 14 }
    text heading (20, 34) title { size: 18 weight: 600 color: #172b30 }
    text caption (20, 58) status { size: 14 color: #435e65 }
  }
  on click -> press
}
`,
    steps: [
      "Split designs into files by page and feature by default. Keep a large design in one named folder with an entry file and relative imports for its modules. See topic project for lloom.design.json, @page, @viewport, flows and a multi-file example.",
      "For a single file, save starterSource as UTF-8. The first Region is the entry. Customize instances with props. Use topic design for UI decisions and composition for DSL syntax. Use icons to find built-in names.",
      "A state lists layers bottom to top. Declare at most one default state per Region. Explicit state selection overrides it. With neither selection nor default, ordinary layers are visible and portals are hidden.",
      "TaskCard emits press with on click -> press. Design handles @setState on the receiving instance. For navigation, bind the page output to event in the Surface's flows. See topic project for a working round trip.",
      "Run check and render TaskBoard without state to verify Overview, then use states all with format png. Test interactions in Design run mode. Static renders do not dispatch events.",
      "For many screens, use gallery with states all and format png for paged previews of local @gallery Regions. Inspect details with render. See topic verification for paging, sizes and comparisons.",
      "For edits, see topic editing. Inspect the instance, its containing layer and the shared definition to identify affected states and references. Preserve the user's scope. Keep reviews read-only.",
      "Use outline or inspect for exact targets and revision. Use propose, then check and render the proposalId against the original file at the same state and size. Only apply authorized edits.",
      "Share the editable .lloom link as the default design deliverable and include lloom.design.json for projects. Preview in VS Code or Design Web. Export PNG or SVG only when the task needs static evidence.",
    ],
  };
}
