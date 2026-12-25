import { describe, expect, it } from "vitest";
import { parseRunCommand } from "../src/fetch.js";

describe("parseRunCommand on docker lines", () => {
  it("takes the line that runs the image, not the one that pulls it", () => {
    const note = "docker pull ghcr.io/acme/acme-mcp\ndocker run -i --rm ghcr.io/acme/acme-mcp";
    expect(parseRunCommand(note)).toEqual({ command: "docker", args: ["run", "-i", "--rm", "ghcr.io/acme/acme-mcp"] });
  });

  it("names no start command when the note only pulls", () => {
    expect(parseRunCommand("docker pull ghcr.io/acme/acme-mcp")).toBeNull();
  });
});
