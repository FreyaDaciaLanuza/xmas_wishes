# Christmas Wish Exchange

Visitors leave a message and receive one random message that someone else left earlier.

    server.js        the server and database logic
    public/          the web page (HTML, CSS, JavaScript)
    .env.example     template for your private settings

## 1. Set up the free MongoDB database (Atlas)

Button names in Atlas change from time to time, so look for the closest match.

1. Sign up at https://www.mongodb.com/cloud/atlas/register
2. Click **Create** (a cluster) and choose the **Free** tier. Pick a region near your visitors (Singapore for the Philippines, if offered).
3. **Create a database user** with a username and password. This is separate from your Atlas login. Use a long password with letters and numbers only, so it needs no special encoding.
4. **Network access:** add your current IP address.
5. On your cluster, click **Connect** > **Drivers** > Node.js and copy the connection string. It looks like:

       mongodb+srv://USERNAME:<db_password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority

6. Replace `<db_password>` (including the `< >`) with the database user's password.

You do not need to create the database or collection. The app creates them and adds five starter messages on first run.

## 2. Run it on your computer

1. Install Node.js (version 20.19 or newer) from https://nodejs.org
2. Unzip the project and open a terminal inside the `christmas-wishes` folder.
3. Run `npm install`
4. Copy `.env.example` to a new file named `.env` (Windows: `copy .env.example .env`, Mac/Linux: `cp .env.example .env`).
5. Open `.env` and paste your connection string after `MONGODB_URI=`
6. Run `npm start`
7. Open http://localhost:3000

Press Ctrl + C to stop.

## 3. Put it online for free (Render)

1. Create a GitHub repository and upload the project. **Do not upload `.env` or `node_modules`.** If you drag and drop on the GitHub website, leave them out yourself.
2. Sign up at https://render.com, click **New** > **Web Service**, and connect the repository.
3. Settings:
   - Build command: `npm install`
   - Start command: `npm start`
   - Instance type: **Free**
4. Add environment variables: `MONGODB_URI`, `DB_NAME` = `christmas`, `REQUIRE_APPROVAL` = `true` or `false`.
5. In Atlas **Network Access**, allow Render to connect. The simplest way is to add `0.0.0.0/0` (any address). This leaves your password as the main protection, so make it strong. The stricter option is to add only the outbound IP addresses Render shows for your service.
6. Deploy, then share your `https://your-name.onrender.com` link.

## 4. Day-to-day operation

In Atlas, open your cluster's data browser (**Browse Collections** or **Data Explorer**), then `christmas` > `messages`.

| Task | How |
|---|---|
| Read messages | Open the `messages` collection |
| Remove a bad message | Use the delete (trash) icon on it |
| Hide without deleting | Edit it and set `approved` to `false` |
| Approve a pending message | Filter `{ "approved": false }`, edit, set `approved` to `true` (keep the type Boolean) |
| Add your own message | Insert a document: `{ "name": "Santa", "message": "Ho ho ho!", "senderId": "seed", "approved": true }` |
| Back up | Export the collection with MongoDB Compass (free desktop app) |

**Moderation:** set `REQUIRE_APPROVAL=true` if strangers will use the site. New messages then stay hidden until you approve them. The built-in word filter is very basic and easy to get around; it can also reject innocent words that contain a blocked one. Edit `BLOCKED_WORDS` in `server.js`.

## Free tier limits

- Atlas Free: 0.5 GB of storage and up to 500 connections.
- Atlas pauses a Free cluster after 30 days with no connections. You can resume it in Atlas. Export your messages before a long break, such as after the holidays.
- Render Free: the site sleeps after 15 minutes without traffic, and the next visit takes about a minute to load.

## Other settings built in

- Messages: 300 characters. Names: 30.
- 5 submissions per minute per IP address (people on the same Wi-Fi share this).
- Links, email addresses and long numbers are rejected.
- You will not receive your own messages back (tracked by an anonymous ID in your browser).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing MONGODB_URI` | The `.env` file is missing or named wrongly (e.g. `.env.txt`) |
| `bad auth` / `Authentication failed` | Wrong database username or password in the connection string |
| Timeout or `Server selection` error | Your IP is not in Atlas Network Access, or the cluster is paused |
| `querySrv` error | Check the cluster address; try another network or DNS |
| Opening `index.html` directly does not send | Run `npm start` and use http://localhost:3000 |
