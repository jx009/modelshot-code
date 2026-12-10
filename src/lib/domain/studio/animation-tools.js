// HTML 视频的 27 个工具定义（对标 svganimate.ai）
export const HTML_VIDEO_TOOLS = [
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Write or update a project file. Use this to create HTML, CSS, JavaScript, or asset files. For images, write base64 data URLs.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path relative to project root (e.g. 'index.html', 'style.css', 'assets/logo.svg')" },
          content: { type: "string", description: "Full file content. For images, use data URL format: data:image/png;base64,..." }
        },
        required: ["path", "content"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read the current content of a project file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path to read" }
        },
        required: ["path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List all files in the project.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Delete a project file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "File path to delete" }
        },
        required: ["path"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "run_code",
      description: "Execute JavaScript code in a sandbox and return the result. Use for calculations or data transformations.",
      parameters: {
        type: "object",
        properties: {
          code: { type: "string", description: "JavaScript code to execute" }
        },
        required: ["code"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web for information. Returns search results with titles, URLs, and snippets.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query" }
        },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "fetch_url",
      description: "Fetch content from a URL. Use to download images, fetch API data, or scrape web content.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "URL to fetch" },
          as_base64: { type: "boolean", description: "If true, return binary content as base64. Use for images." }
        },
        required: ["url"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "generate_image",
      description: "Generate an image using AI. Returns a data URL.",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Image generation prompt" },
          width: { type: "number", description: "Image width in pixels" },
          height: { type: "number", description: "Image height in pixels" }
        },
        required: ["prompt"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "ask_user_question",
      description: "Ask the user a question and wait for their answer. Use when you need clarification or additional input.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string", description: "Question to ask the user" },
          options: { type: "array", items: { type: "string" }, description: "Optional: multiple choice options" }
        },
        required: ["question"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "confirm_script",
      description: "Show the user a preview of the HTML and ask for confirmation before finalizing. Use this before completing the project.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string", description: "Message explaining what you've built" }
        },
        required: ["message"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "style_previews",
      description: "Generate multiple style variations for the user to choose from. Returns a list of preview URLs.",
      parameters: {
        type: "object",
        properties: {
          base_html: { type: "string", description: "Base HTML structure" },
          style_options: { type: "array", items: { type: "object", properties: { label: { type: "string" }, css: { type: "string" } } }, description: "Array of style variations" }
        },
        required: ["base_html", "style_options"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "snapshot_check",
      description: "Take a visual snapshot of the current HTML and check if it matches the requirements. Returns a screenshot and analysis.",
      parameters: {
        type: "object",
        properties: {
          check_points: { type: "array", items: { type: "string" }, description: "List of things to verify in the snapshot" }
        },
        required: ["check_points"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "set_duration",
      description: "Set the total video duration in seconds.",
      parameters: {
        type: "object",
        properties: {
          duration: { type: "number", description: "Duration in seconds (1-120)" }
        },
        required: ["duration"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "set_dimensions",
      description: "Set the video canvas dimensions.",
      parameters: {
        type: "object",
        properties: {
          width: { type: "number", description: "Width in pixels" },
          height: { type: "number", description: "Height in pixels" }
        },
        required: ["width", "height"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "add_audio",
      description: "Add background audio to the video. Provide a URL or upload audio data.",
      parameters: {
        type: "object",
        properties: {
          source: { type: "string", description: "Audio URL or base64 data URL" },
          volume: { type: "number", description: "Volume level 0-1, default 1" },
          loop: { type: "boolean", description: "Whether to loop the audio" }
        },
        required: ["source"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "lint_check",
      description: "Run linting checks on the project files. Returns warnings and errors.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "contract_check",
      description: "Verify GSAP usage contract: CDN link present, animationDuration matches total duration, all animations use GSAP.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "estimate_tokens",
      description: "Estimate remaining token budget for this session.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "list_dependencies",
      description: "List all external dependencies (CDN links, fonts, etc.) used in the project.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "optimize_assets",
      description: "Optimize images and other assets to reduce file size.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "preview_frame",
      description: "Preview the video at a specific time point. Returns a screenshot.",
      parameters: {
        type: "object",
        properties: {
          time: { type: "number", description: "Time in seconds" }
        },
        required: ["time"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "export_config",
      description: "Get the final export configuration for the video.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "set_metadata",
      description: "Set video metadata (title, description, tags).",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          tags: { type: "array", items: { type: "string" } }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "checkpoint",
      description: "Create a checkpoint of the current project state. Use before making major changes.",
      parameters: {
        type: "object",
        properties: {
          label: { type: "string", description: "Checkpoint label" }
        },
        required: ["label"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "restore_checkpoint",
      description: "Restore project to a previous checkpoint.",
      parameters: {
        type: "object",
        properties: {
          label: { type: "string", description: "Checkpoint label to restore" }
        },
        required: ["label"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "complete",
      description: "Mark the project as complete and finalize the video. Call this when the user confirms everything is ready.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string", description: "Completion message" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "report_error",
      description: "Report a critical error that prevents continuing. The session will be marked as failed.",
      parameters: {
        type: "object",
        properties: {
          error: { type: "string", description: "Error message" },
          details: { type: "string", description: "Additional error details" }
        },
        required: ["error"]
      }
    }
  }
];

// SVG 动画的 6 个工具定义
export const SVG_ANIMATION_TOOLS = [
  {
    type: "function",
    function: {
      name: "write_svg",
      description: "Write or update the SVG file content.",
      parameters: {
        type: "object",
        properties: {
          content: { type: "string", description: "Complete SVG markup with animations" }
        },
        required: ["content"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "read_svg",
      description: "Read the current SVG content.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "ask_user_question",
      description: "Ask the user a question and wait for their answer.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: { type: "array", items: { type: "string" } }
        },
        required: ["question"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "preview_animation",
      description: "Preview the current SVG animation. Returns a preview URL.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "set_duration",
      description: "Set the animation duration in seconds.",
      parameters: {
        type: "object",
        properties: {
          duration: { type: "number", description: "Duration in seconds (1-60)" }
        },
        required: ["duration"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "complete",
      description: "Mark the SVG animation as complete.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string" }
        }
      }
    }
  }
];

// 服务端已实现执行逻辑的工具。只有这些会下发给模型，其余定义仅为后续扩展保留，
// 避免模型去调用没有实现的空壳工具。
const IMPLEMENTED = {
  html: ["write_file", "read_file", "ask_user_question", "set_duration", "complete", "report_error"],
  svg: ["write_svg", "read_svg", "ask_user_question", "set_duration", "complete"],
};

export function animationTools(kind) {
  const catalog = kind === "html" ? HTML_VIDEO_TOOLS : SVG_ANIMATION_TOOLS;
  return catalog.filter(tool => IMPLEMENTED[kind].includes(tool.function.name));
}
