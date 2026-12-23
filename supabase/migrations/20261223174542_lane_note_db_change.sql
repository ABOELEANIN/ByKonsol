-- The db-change workflow asks for the lane by itself (docs/deploy-lanes.md).
set local lock_timeout = '3s';
comment on function ops.fn_lane_keep(text, text, integer) is 'Call it right before every step that changes something: gives 10 more minutes, and fails when the lane was lost. The db-change workflow calls it for the thread before every migration';
