export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      ai_daily_usage: {
        Row: {
          cost_usd: number
          day: string
          failed: number
          input_tokens: number
          model: string
          output_tokens: number
          texts: number
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number
          day: string
          failed?: number
          input_tokens?: number
          model: string
          output_tokens?: number
          texts?: number
        }
        Update: {
          cost_usd?: number
          day?: string
          failed?: number
          input_tokens?: number
          model?: string
          output_tokens?: number
          texts?: number
        }
        Relationships: []
      }
      credit_accounts: {
        Row: {
          extra_balance: number
          monthly_balance: number
          monthly_period: string
          plan_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          extra_balance?: number
          monthly_balance?: number
          monthly_period?: string
          plan_id?: string
          user_id: string
        }
        Update: {
          extra_balance?: number
          monthly_balance?: number
          monthly_period?: string
          plan_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_accounts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "credit_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_grants: {
        Row: {
          created_at: string
          credits: number
          id: number
          reference: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits: number
          id?: never
          reference: string
          user_id: string
        }
        Update: {
          created_at?: string
          credits?: number
          id?: never
          reference?: string
          user_id?: string
        }
        Relationships: []
      }
      credit_plans: {
        Row: {
          id: string
          monthly_credits: number
        }
        ComputedFields: never
        Insert: {
          id: string
          monthly_credits: number
        }
        Update: {
          id?: string
          monthly_credits?: number
        }
        Relationships: []
      }
      game_alliances: {
        Row: {
          betrayed_by_tribute_id: string | null
          created_at: string
          dissolved_phase_id: string | null
          formed_phase_id: string | null
          game_id: string
          id: string
          status: string
          tribute_ids: string[]
        }
        ComputedFields: never
        Insert: {
          betrayed_by_tribute_id?: string | null
          created_at?: string
          dissolved_phase_id?: string | null
          formed_phase_id?: string | null
          game_id: string
          id?: string
          status?: string
          tribute_ids: string[]
        }
        Update: {
          betrayed_by_tribute_id?: string | null
          created_at?: string
          dissolved_phase_id?: string | null
          formed_phase_id?: string | null
          game_id?: string
          id?: string
          status?: string
          tribute_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "game_alliances_betrayed_by_tribute_id_fkey"
            columns: ["betrayed_by_tribute_id"]
            isOneToOne: false
            referencedRelation: "tributes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_alliances_dissolved_phase_id_fkey"
            columns: ["dissolved_phase_id"]
            isOneToOne: false
            referencedRelation: "game_phases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_alliances_formed_phase_id_fkey"
            columns: ["formed_phase_id"]
            isOneToOne: false
            referencedRelation: "game_phases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_alliances_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_phase_events: {
        Row: {
          created_at: string
          event_category: string
          event_order: number
          game_id: string
          id: string
          killer_ids: string[] | null
          narrative_model: string | null
          narrative_text: string
          outcome_type: string
          phase_id: string
          requested_at: string | null
          state_delta: NonNullable<Json>
          thematic_context: Json | null
          tribute_ids: string[]
          victim_ids: string[] | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_category: string
          event_order: number
          game_id: string
          id?: string
          killer_ids?: string[] | null
          narrative_model?: string | null
          narrative_text?: string
          outcome_type: string
          phase_id: string
          requested_at?: string | null
          state_delta?: NonNullable<Json>
          thematic_context?: Json | null
          tribute_ids?: string[]
          victim_ids?: string[] | null
        }
        Update: {
          created_at?: string
          event_category?: string
          event_order?: number
          game_id?: string
          id?: string
          killer_ids?: string[] | null
          narrative_model?: string | null
          narrative_text?: string
          outcome_type?: string
          phase_id?: string
          requested_at?: string | null
          state_delta?: NonNullable<Json>
          thematic_context?: Json | null
          tribute_ids?: string[]
          victim_ids?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "game_phase_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_phase_events_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "game_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      game_phases: {
        Row: {
          created_at: string
          day_number: number
          fallen_tribute_ids: string[]
          game_id: string
          id: string
          phase_order: number
          phase_type: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_number?: number
          fallen_tribute_ids?: string[]
          game_id: string
          id?: string
          phase_order: number
          phase_type: string
          status?: string
        }
        Update: {
          created_at?: string
          day_number?: number
          fallen_tribute_ids?: string[]
          game_id?: string
          id?: string
          phase_order?: number
          phase_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_phases_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          alive_count: number
          archived_at: string | null
          arena_description: string
          arena_name: string
          created_at: string
          current_day: number
          current_phase_type: string
          deleted_at: string | null
          ended_at: string | null
          id: string
          is_favorite: boolean
          last_played_at: string
          narrator: Database["public"]["Enums"]["narrator"]
          phase_count: number
          rematch_of: string | null
          runtime_npcs: NonNullable<Json>
          settings: NonNullable<Json>
          status: Database["public"]["Enums"]["game_status"]
          title: string
          tribute_count: number
          updated_at: string
          user_id: string
          winner_id: string | null
        }
        ComputedFields: never
        Insert: {
          alive_count?: number
          archived_at?: string | null
          arena_description?: string
          arena_name?: string
          created_at?: string
          current_day?: number
          current_phase_type?: string
          deleted_at?: string | null
          ended_at?: string | null
          id?: string
          is_favorite?: boolean
          last_played_at?: string
          narrator?: Database["public"]["Enums"]["narrator"]
          phase_count?: number
          rematch_of?: string | null
          runtime_npcs?: NonNullable<Json>
          settings?: NonNullable<Json>
          status?: Database["public"]["Enums"]["game_status"]
          title?: string
          tribute_count?: number
          updated_at?: string
          user_id: string
          winner_id?: string | null
        }
        Update: {
          alive_count?: number
          archived_at?: string | null
          arena_description?: string
          arena_name?: string
          created_at?: string
          current_day?: number
          current_phase_type?: string
          deleted_at?: string | null
          ended_at?: string | null
          id?: string
          is_favorite?: boolean
          last_played_at?: string
          narrator?: Database["public"]["Enums"]["narrator"]
          phase_count?: number
          rematch_of?: string | null
          runtime_npcs?: NonNullable<Json>
          settings?: NonNullable<Json>
          status?: Database["public"]["Enums"]["game_status"]
          title?: string
          tribute_count?: number
          updated_at?: string
          user_id?: string
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "games_rematch_of_fkey"
            columns: ["rematch_of"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_winner_id_fkey"
            columns: ["winner_id"]
            isOneToOne: false
            referencedRelation: "tributes"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
          username: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      tributes: {
        Row: {
          avatar_url: string | null
          created_at: string
          death_phase_id: string | null
          district: number
          game_id: string
          gender: Database["public"]["Enums"]["tribute_gender"]
          id: string
          inventory: NonNullable<Json>
          kill_count: number
          name: string
          personality: string | null
          physical_aspect: string | null
          placement: number | null
          stats: NonNullable<Json>
          status: Database["public"]["Enums"]["tribute_status"]
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          death_phase_id?: string | null
          district: number
          game_id: string
          gender?: Database["public"]["Enums"]["tribute_gender"]
          id?: string
          inventory?: NonNullable<Json>
          kill_count?: number
          name: string
          personality?: string | null
          physical_aspect?: string | null
          placement?: number | null
          stats?: NonNullable<Json>
          status?: Database["public"]["Enums"]["tribute_status"]
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          death_phase_id?: string | null
          district?: number
          game_id?: string
          gender?: Database["public"]["Enums"]["tribute_gender"]
          id?: string
          inventory?: NonNullable<Json>
          kill_count?: number
          name?: string
          personality?: string | null
          physical_aspect?: string | null
          placement?: number | null
          stats?: NonNullable<Json>
          status?: Database["public"]["Enums"]["tribute_status"]
        }
        Relationships: [
          {
            foreignKeyName: "tributes_death_phase_id_fkey"
            columns: ["death_phase_id"]
            isOneToOne: false
            referencedRelation: "game_phases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tributes_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_ledger: {
        Row: {
          cost_usd: number | null
          created_at: string
          credits: number
          event_id: string | null
          finished_at: string | null
          id: number
          input_tokens: number | null
          kind: string
          model: string | null
          outcome: string | null
          output_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number | null
          created_at?: string
          credits?: number
          event_id?: string | null
          finished_at?: string | null
          id?: never
          input_tokens?: number | null
          kind: string
          model?: string | null
          outcome?: string | null
          output_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          cost_usd?: number | null
          created_at?: string
          credits?: number
          event_id?: string | null
          finished_at?: string | null
          id?: never
          input_tokens?: number | null
          kind?: string
          model?: string | null
          outcome?: string | null
          output_tokens?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_ledger_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "game_phase_events"
            referencedColumns: ["id"]
          },
        ]
      }
      user_presets: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          payload: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name: string
          payload: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_game_limits: {
        Args: { p_limits: Json; p_user_id: string }
        Returns: undefined
      }
      claim_account_export: {
        Args: { p_daily: number; p_user_id: string }
        Returns: boolean
      }
      claim_ai_request: {
        Args: {
          p_app_daily_usd: number
          p_credits: number
          p_event_attempts: number
          p_event_id: string
          p_user_hourly: number
          p_user_id: string
        }
        Returns: {
          claim_id: number
          credits_left: number
          status: string
        }[]
      }
      commit_game_phase: {
        Args: {
          p_alliances: Json
          p_events: Json
          p_game_id: string
          p_is_finished: boolean
          p_new_npcs: Json
          p_phase: Json
          p_tributes: Json
          p_user_id: string
          p_winner_id: string
        }
        Returns: undefined
      }
      create_game: {
        Args: {
          p_alliances: Json
          p_events: Json
          p_game: Json
          p_is_finished: boolean
          p_limits: Json
          p_new_npcs: Json
          p_phase: Json
          p_roster: Json
          p_tributes: Json
          p_user_id: string
          p_winner_id: string
        }
        Returns: string
      }
      finish_ai_request: {
        Args: { p_claim_id: number; p_text: string; p_usage: Json }
        Returns: number
      }
      get_account_records: { Args: { p_user_id: string }; Returns: Json }
      get_my_credits: {
        Args: Record<PropertyKey, never>
        Returns: {
          extra: number
          monthly: number
          monthly_allowance: number
          renews_on: string
        }[]
      }
      grant_credits: {
        Args: { p_credits: number; p_reference: string; p_user_id: string }
        Returns: boolean
      }
      list_game_archive: {
        Args: {
          p_cursor_id?: string
          p_cursor_played_at?: string
          p_limit?: number
          p_newest_first?: boolean
          p_search?: string
          p_view?: string
        }
        Returns: {
          alive_count: number
          archived_at: string
          arena_name: string
          created_at: string
          current_day: number
          current_phase_type: string
          deleted_at: string
          id: string
          is_favorite: boolean
          last_played_at: string
          rematch_of: string
          rematch_title: string
          status: Database["public"]["Enums"]["game_status"]
          title: string
          tribute_count: number
          victors: Json
        }[]
      }
      lock_credit_account: {
        Args: { p_user_id: string }
        Returns: {
          extra_balance: number
          monthly_balance: number
          monthly_period: string
          plan_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "credit_accounts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      purge_expired_sessions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      purge_trashed_games: { Args: Record<PropertyKey, never>; Returns: number }
      purge_usage_ledger: { Args: Record<PropertyKey, never>; Returns: number }
    }
    Enums: {
      game_status: "setup" | "in_progress" | "finished"
      narrator: "standard" | "premium"
      tribute_gender: "male" | "female" | "non_binary" | "unspecified"
      tribute_status: "alive" | "dead"
      user_role: "user" | "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      game_status: ["setup", "in_progress", "finished"],
      narrator: ["standard", "premium"],
      tribute_gender: ["male", "female", "non_binary", "unspecified"],
      tribute_status: ["alive", "dead"],
      user_role: ["user", "admin"],
    },
  },
} as const
