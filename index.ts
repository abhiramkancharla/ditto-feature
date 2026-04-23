import "dotenv/config";

import { IMessageSDK } from "@photon-ai/imessage-kit";
import { handleMessage } from "./core/agent.js";

const sdk = new IMessageSDK({
    watcher: {
        pollInterval: 3000,
        unreadOnly: true,
    },
})

const handledMessageGuids = new Set<string>();

async function main(): Promise<void> {
    console.log("Future You Running!");

    await sdk.startWatching({

        onDirectMessage: async (msg) => {
            if (msg.isFromMe) return;

            if (handledMessageGuids.has(msg.guid)) {
                console.log(`Skipping duplicate message guid: ${msg.guid}`);
                return;
            }
            handledMessageGuids.add(msg.guid);

            console.log("Got msg!");

            const reply = await handleMessage(msg.text ?? "", msg.sender);

            console.log(reply);

            if (reply.startsWith("doubleSend")) {
                const body = reply.split(":");
                const options = body[1]?.split("|");

                const address = options![0];
                const feedbackFull = options![1];

                const numb = feedbackFull?.split("*")[0];
                const feed = feedbackFull?.split("*")[1];

                await sdk.send(msg.sender, address || "Error");

                if (numb) {
                    await sdk.send(numb, feed || "Error giving feedback");
                } else {
                    console.log("Invalid number!");
                }
            } else {
                await sdk.send(msg.sender, reply)
            }

            console.log("Sent!");
        },

        onError: (err) => console.error("Error:", err),
    })
}

main()

process.on("SIGINT", async () => {
    await sdk.close();
    process.exit(0);
})