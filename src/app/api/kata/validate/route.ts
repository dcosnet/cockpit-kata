import { NextRequest, NextResponse } from "next/server";

/**
 * Validate an image without uploading it.
 * Used for the "Validate" step of the import wizard.
 * Accepts file metadata and returns validation results.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { fileName, fileSize, imageType } = body as {
      fileName: string;
      fileSize: number;
      imageType: "rootfs" | "initrd";
    };

    if (!fileName || !fileSize || !imageType) {
      return NextResponse.json(
        { error: "Missing required fields: fileName, fileSize, imageType" },
        { status: 400 }
      );
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    if (imageType === "rootfs") {
      // Extension check
      if (!fileName.endsWith(".tar.gz") && !fileName.endsWith(".tgz")) {
        errors.push("File must be a .tar.gz or .tgz archive");
      }
      // Size checks
      if (fileSize > 2 * 1024 * 1024 * 1024) {
        warnings.push("Rootfs exceeds 2GiB — boot performance may be degraded");
      }
      if (fileSize < 10 * 1024 * 1024) {
        errors.push("Rootfs too small — likely missing required system components");
      }
    } else {
      // Extension check (warning only — initrd can have unusual names)
      const validExt =
        fileName.endsWith(".img") ||
        fileName.endsWith(".cpio.gz") ||
        fileName.endsWith(".lz4");
      if (!validExt) {
        warnings.push(
          "Initrd file extension is unconventional — expected .img, .cpio.gz, or .lz4"
        );
      }
      // Size checks
      if (fileSize > 512 * 1024 * 1024) {
        warnings.push("Initrd exceeds 512MiB — boot performance may be degraded");
      }
      if (fileSize < 1024 * 1024) {
        errors.push("Initrd too small — likely missing kata-agent or init system");
      }
    }

    return NextResponse.json({
      valid: errors.length === 0,
      errors,
      warnings,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Validation failed", details: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
