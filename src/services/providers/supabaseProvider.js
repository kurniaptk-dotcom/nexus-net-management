import { supabase } from "../../lib/supabase.js";

export const EVIDENCE_BUCKET = "evidence-photos";

export const supabaseDataProvider = {
  async fetchAll(table) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("id", { ascending: true })
      .limit(5000);
    if (error) throw error;
    return data;
  },

  async insert(table, row) {
    const { data, error } = await supabase.from(table).insert(row).select().single();
    if (error) throw error;
    return data;
  },

  async update(table, id, updates) {
    const { data, error } = await supabase
      .from(table)
      .update(updates)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async remove(table, id) {
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) throw error;
  },

  async upsert(table, rows, onConflict = "id") {
    const { data, error } = await supabase
      .from(table)
      .upsert(rows, { onConflict })
      .select();
    if (error) throw error;
    return data;
  },
};

export const supabaseStorageProvider = {
  async uploadFile(filePath, blob, { bucket = EVIDENCE_BUCKET, contentType = "image/jpeg" } = {}) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(filePath, blob, {
        contentType: blob.type || contentType,
        upsert: true,
      });

    if (error) throw error;

    const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(data.path);
    return publicData?.publicUrl || null;
  },
};
