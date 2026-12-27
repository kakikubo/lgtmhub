export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      daily_upload_counts: {
        Row: {
          count: number
          date: string
          user_id: string
        }
        Insert: {
          count?: number
          date: string
          user_id: string
        }
        Update: {
          count?: number
          date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_upload_counts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          created_at: string
          id: string
          lgtm_image_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lgtm_image_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lgtm_image_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_lgtm_image_id_fkey"
            columns: ["lgtm_image_id"]
            isOneToOne: false
            referencedRelation: "lgtm_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lgtm_images: {
        Row: {
          created_at: string
          deleted_at: string | null
          file_size_bytes: number
          height: number
          id: string
          image_url: string
          is_animated: boolean
          mime_type: string
          original_url: string
          p_hash: string
          status: string
          updated_at: string
          uploader_id: string
          width: number
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          file_size_bytes: number
          height: number
          id?: string
          image_url: string
          is_animated?: boolean
          mime_type?: string
          original_url: string
          p_hash: string
          status?: string
          updated_at?: string
          uploader_id: string
          width: number
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          file_size_bytes?: number
          height?: number
          id?: string
          image_url?: string
          is_animated?: boolean
          mime_type?: string
          original_url?: string
          p_hash?: string
          status?: string
          updated_at?: string
          uploader_id?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "lgtm_images_uploader_id_fkey"
            columns: ["uploader_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_buckets: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        Insert: {
          count: number
          key: string
          window_start: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          avatar_url: string
          created_at: string
          display_name: string
          github_login: string
          id: string
          is_admin: boolean
          updated_at: string
        }
        Insert: {
          avatar_url: string
          created_at?: string
          display_name: string
          github_login: string
          id: string
          is_admin?: boolean
          updated_at?: string
        }
        Update: {
          avatar_url?: string
          created_at?: string
          display_name?: string
          github_login?: string
          id?: string
          is_admin?: boolean
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      create_lgtm_image: {
        Args: {
          p_file_size_bytes: number
          p_height: number
          p_image_url: string
          p_is_animated: boolean
          p_mime_type: string
          p_original_url: string
          p_p_hash: string
          p_uploader_id: string
          p_width: number
        }
        Returns: {
          created_at: string
          deleted_at: string | null
          file_size_bytes: number
          height: number
          id: string
          image_url: string
          is_animated: boolean
          mime_type: string
          original_url: string
          p_hash: string
          status: string
          updated_at: string
          uploader_id: string
          width: number
        }[]
        SetofOptions: {
          from: "*"
          to: "lgtm_images"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      find_similar_lgtm_image: {
        Args: {
          p_exclude_id?: string
          p_max_distance: number
          p_p_hash: string
        }
        Returns: string
      }
      increment_daily_upload_count: {
        Args: { p_date: string; p_max?: number; p_user_id: string }
        Returns: number
      }
      list_random_lgtm_images: {
        Args: { p_limit: number }
        Returns: {
          created_at: string
          deleted_at: string | null
          file_size_bytes: number
          height: number
          id: string
          image_url: string
          is_animated: boolean
          mime_type: string
          original_url: string
          p_hash: string
          status: string
          updated_at: string
          uploader_id: string
          width: number
        }[]
        SetofOptions: {
          from: "*"
          to: "lgtm_images"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      release_daily_upload_count: {
        Args: { p_date: string; p_user_id: string }
        Returns: number
      }
      soft_delete_lgtm_image: {
        Args: { p_id: string; p_uploader_id: string }
        Returns: number
      }
      update_lgtm_image_after_regenerate: {
        Args: {
          p_file_size_bytes: number
          p_height: number
          p_id: string
          p_image_url: string
          p_is_animated: boolean
          p_original_url?: string
          p_p_hash: string
          p_requester_id: string
          p_width: number
        }
        Returns: {
          created_at: string
          deleted_at: string | null
          file_size_bytes: number
          height: number
          id: string
          image_url: string
          is_animated: boolean
          mime_type: string
          original_url: string
          p_hash: string
          status: string
          updated_at: string
          uploader_id: string
          width: number
        }[]
        SetofOptions: {
          from: "*"
          to: "lgtm_images"
          isOneToOne: false
          isSetofReturn: true
        }
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

