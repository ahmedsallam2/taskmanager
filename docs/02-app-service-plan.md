# Step 2: App Service Plan

## Concept

App Service splits hosting into two resources. This is the most important idea in App Service:

| | App Service Plan | Web App |
|---|---|---|
| What it is | The compute (servers) | The application running on that compute |
| DevOps analogy | A node or VM | A container or pod |
| Billed? | **Yes, all cost is here** | No |
| Defines | CPU, RAM, instance count, available features | Code, runtime, configuration |

Several web apps can share one plan and its resources, and are billed once.

The plan's **pricing tier** sets its size and features:

| Tier | Use |
|---|---|
| Free (F1) | Trials only. Limited CPU minutes, no SSL on custom domains |
| Basic (B1) | Dev and learning. Used here |
| Premium v3 / v4 | Production. Adds deployment slots and autoscale. We scale up to it temporarily in later phases |

We created the plan on its own, before the web app, to make the split between the two visible. The portal can also create both together.

## Settings

Portal → **App Service plans** → **+ Create**

| Field | Value | Why |
|---|---|---|
| Resource Group | `sallam-RG` | From step 1 |
| Name | `sallam-taskmanager-ASP` | `ASP` = App Service Plan |
| Operating System | Linux | Cheaper than Windows, and Java runs natively on it |
| Region | East US | Same region as the resource group |
| Pricing plan | Basic B1 | 1 core, 1.75 GB RAM. Enough for learning |
| Zone redundancy | Disabled | Not needed for learning |
| Tag | `project: task manager` | |

## Result

![Pricing tiers with Basic B1 selected](images/07-scale-down-b1.png)

*(Screenshot taken in [step 7f](07-deployment-slots.md#7f-clean-up), when the plan went back to B1. It shows every tier's size and price.)*

![App Service Plan overview](images/02-asp-overview.png)

## Notes

- The plan is billed per hour from the moment it exists, even with no apps on it.
- **Stopping a web app does not stop billing.** To stop paying, delete the plan or scale it down to Free (F1).
- The portal sometimes preselects a Premium tier. Always check the SKU on the review page.
