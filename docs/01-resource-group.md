# Step 1: Resource Group

## Concept

Everything you create in Azure is a **resource** (a web app, a database, a key vault). Every resource lives in a **resource group**: a logical container for the resources of one project or environment, similar to a namespace in Kubernetes.

A resource group gives you:

- **One lifecycle.** Deleting the group deletes everything in it, so nothing is left running and costing money.
- **One access boundary.** RBAC roles assigned on the group apply to every resource inside it.
- **One cost view.** Cost Management can show what this project spent on its own.

## Settings

Portal → **Resource groups** → **+ Create**

| Field | Value | Why |
|---|---|---|
| Subscription | Microsoft Azure Sponsorship | Shared intern subscription |
| Resource group | `sallam-RG` | Owner prefix, because the subscription is shared |
| Region | East US | Where the group's metadata is stored. All project resources use the same region |
| Tag | `project: task manager` | Lets us filter cost and resources by project |

## Result

![Resource group in the list](images/01-rg-list.png)

## Notes

- The resource group itself is free. Only the resources inside it cost money.
- The region of the group does not force the region of its resources, but keeping them the same avoids cross-region latency and data-transfer cost.
