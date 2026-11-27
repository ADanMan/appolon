# Demo sandboxes

Start the persistent workspace with `npm start`, then choose **Start fresh demo** in Book data and open the new link. Each demo starts with the original synthetic accounts, prices, holdings and rules. It does not copy the current book or modify any existing book.

Each sandbox uses an independent in-memory SQLite database and a separate automatically assigned port on `127.0.0.1`. Its header and banner identify the temporary book. Edits persist while the owning server runs, even if you close the browser tab. Creating another demo gives you fresh sample data while retaining earlier demos.

The owner and all descendant workspaces share a four-sandbox limit. At the limit, export any work you need before restarting the owner. There is no destructive reset or individual session deletion command. Closing the owning server closes every sandbox listener and database. Closing an intermediate browser tab does not stop its server.

## Run without a database file

```sh
npm run sandbox
```

This starts the main web workspace entirely in memory, with synthetic sample data. No database file or data directory is created. Use `PORT` to choose a port, or `PORT=0` for an automatically assigned port. The startup message prints the actual URL.

`APPOLON_DB=:memory: npm start` also preserves SQLite's special in-memory path. `npm run demo` is a separate command-line example, without a web server.

## Keep sandbox work

Choose **Export JSON** in the sandbox before stopping its owning server. Restore the saved snapshot into a new persistent file:

```sh
npm run restore -- appolon-book.json data/restored-demo.sqlite
APPOLON_DB=data/restored-demo.sqlite npm start
```

Restore never overwrites an existing destination. Runtime session URLs and ownership metadata are not part of book exports. A restored book retains accounting and audit records, not a running demo session.

The sandbox uses the same local accounting and simulation workflows as the persistent workspace. It has no live broker, payment or market-data connections. No external account or paid service is required.
