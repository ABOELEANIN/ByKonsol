-- A new size or colour line of a style could never be saved: public.fn_itemx_axes_save does not set label_ar,
-- which had to be filled in since the second Arabic input was taken away (labels are translated by public.record_texts).
set local lock_timeout = '3s';

alter table goods_services.variant_axis alter column label_ar drop not null;
