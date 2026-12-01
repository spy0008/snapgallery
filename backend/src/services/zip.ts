import { Zip, ZipPassThrough } from "fflate";

type ZipFile = {
  name: string;
  url: string;
};

export function createUniqueZipNames(filenames: string[]): string[] {
  const usedNames = new Set<string>();

  return filenames.map((originalName) => {
    // Remove directory paths and unsafe characters
    const filename =
      originalName
        .split(/[\\/]/)
        .pop()
        ?.replace(/[\x00-\x1F\x7F]/g, "")
        .trim()
        .slice(0, 255) || "file";

    const extensionIndex = filename.lastIndexOf(".");

    const hasExtension = extensionIndex > 0;

    const baseName = hasExtension
      ? filename.slice(0, extensionIndex)
      : filename;

    const extension = hasExtension ? filename.slice(extensionIndex) : "";

    let uniqueName = filename;
    let counter = 2;

    while (usedNames.has(uniqueName.toLowerCase())) {
      uniqueName = `${baseName} (${counter})${extension}`;
      counter++;
    }

    usedNames.add(uniqueName.toLowerCase());

    return uniqueName;
  });
}

export function createZipStream(files: ZipFile[]): ReadableStream<Uint8Array> {
  let resume: (() => void) | null = null;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const zip = new Zip((error, data, final) => {
        if (error) {
          controller.error(error);
          return;
        }

        if (data.length > 0) {
          controller.enqueue(data);
        }

        if (final) {
          controller.close();
        }
      });

      const waitForCapacity = () => {
        if (controller.desiredSize !== null && controller.desiredSize <= 0) {
          return new Promise<void>((resolve) => {
            resume = resolve;
          });
        }

        return Promise.resolve();
      };

      try {
        for (const item of files) {
          const response = await fetch(item.url);

          if (!response.ok || !response.body) {
            throw new Error(`Unable to download ${item.name}`);
          }

          const zipFile = new ZipPassThrough(item.name);
          zip.add(zipFile);

          const reader = response.body.getReader();

          try {
            while (true) {
              const { done, value } = await reader.read();

              if (done) break;

              zipFile.push(value);
              await waitForCapacity();
            }
          } finally {
            reader.releaseLock();
          }

          zipFile.push(new Uint8Array(0), true);
        }

        zip.end();
      } catch (error) {
        controller.error(error);
      }
    },

    pull() {
      if (resume) {
        const resolve = resume;
        resume = null;
        resolve();
      }
    },
  });
}
