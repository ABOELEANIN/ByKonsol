# WeCom (WeChat)

People in WeChat write to an organization through **WeChat Customer Service** (微信客服) of WeCom. Managers read and answer on `/wecom`, and
a conversation can be filed on a shipment. One ByKonsol app at WeCom serves every organization; each organization has its own customer
service account, so a message always has one owner.

## What WeChat allows

- The person writes first. There is no way to start a conversation or to send an alert.
- After each message from the person: 5 answers within 48 hours. The database counts them (`public.fn_wecom_send_start`).
- Messages can be fetched for 3 days. A longer interruption loses them.
- When a colleague takes a conversation over in the WeCom app, the app may read it and no longer answer in it.

## How it works

| Part                        | What it does                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------ |
| `/api/wecom/callback`       | WeCom says that there is something new (signed and sealed). Answers at once, then fetches the messages |
| `/api/wecom/sync`           | The database asks every half hour, in case a call was lost                                             |
| `/api/wecom/send`           | Sends an answer after the database has checked and noted it                                            |
| `/api/wecom/setup`          | Tests and saves the keys (portal administrators)                                                       |
| `/api/wecom/accounts`       | Which organization owns which account (portal administrators)                                          |
| `public.wecom_accounts`     | The accounts, and how far their messages were fetched                                                  |
| `public.wecom_contacts`     | The people who wrote, one row for each conversation                                                    |
| `public.wa_messages`        | The messages, beside those of WhatsApp (`channel` = `wecom`)                                           |
| vault secret `wecom_client` | The keys. They never reach a browser, except the callback values for administrators                    |

## Set it up

1. Register the organization at WeCom, create a self-built app, and enter the **corp id** on ALL SETTINGS > WECOM SETTINGS. Save.
2. In the app at WeCom, open _Receive messages_ and paste the callback address, token and AES key shown on ALL SETTINGS > WECOM SETTINGS. Saving there makes
   WeCom call ByKonsol; ALL SETTINGS > WECOM SETTINGS then shows when it was reached.
3. Set up the relay server (below) and add its IP address to the _trusted IPs_ of the app.
4. Under _WeChat Customer Service_, create an account for each organization and allow the app to manage them (API).
5. Enter the **secret** of the app and the relay server on ALL SETTINGS > WECOM SETTINGS, test and save, and choose the organization of each account.

## The relay server

WeCom answers only to IP addresses that are on the list of the app, and the addresses of the web host change. A very small server with a
fixed IP address passes the calls on. With [Caddy](https://caddyserver.com), this is its whole configuration (`/etc/caddy/Caddyfile`):

```
relay.example.com {
	@allowed {
		header X-Relay-Key {$RELAY_KEY}
		path /cgi-bin/*
	}
	handle @allowed {
		reverse_proxy https://qyapi.weixin.qq.com {
			header_up Host qyapi.weixin.qq.com
			header_up -X-Relay-Key
			header_up -X-Forwarded-For
		}
	}
	respond 403
}
```

`RELAY_KEY` is a long random word (for example from `openssl rand -hex 32`) in the environment of the service. Enter the same word on
ALL SETTINGS > WECOM SETTINGS. The access tokens are part of the addresses that pass through, so keep access logs off (Caddy writes none unless told to).
