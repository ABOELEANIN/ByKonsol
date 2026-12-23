import { expect, it } from 'vitest'
import { isWrite } from '@/infra/cache/bcache'

// After a change the browser reads its kept answers again; a change it does not recognise leaves the page with the old ones.
it.each([
  ...['fn_upgrade_request', 'fn_pv2_request_connection', 'fn_order_link', 'fn_order_unlink', 'fn_order_link_reject'],
  ...[
    'fn_director_item_add',
    'fn_flow_publish',
    'fn_recipe_status',
    'fn_nav_menu_reset',
    'fn_act_as_start',
    'fn_item_save',
  ],
])('%s changes something', fn => expect(isWrite(fn)).toBe(true))

it.each([
  ...['fn_upgrade_requests', 'fn_upgrade_status', 'fn_order_links_mine', 'fn_department_assignments', 'fn_companies'],
  ...['fn_template_step_assignments', 'fn_act_as_current', 'fn_my_profile'],
])('%s only reads', fn => expect(isWrite(fn)).toBe(false))
