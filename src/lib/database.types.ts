
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "clients": {
                  Row: {
                    "created_at": string,"full_name": string,"full_name_sort": string | null,"id": string,"phone": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"full_name_sort"?: never,"id"?: string,"phone": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"full_name_sort"?: never,"id"?: string,"phone"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"services": {
                  Row: {
                    "created_at": string,"description": string,"description_sort": string | null,"id": string,"service_date": string,"user_id": string,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description": string,"description_sort"?: never,"id"?: string,"service_date": string,"user_id"?: string,"vehicle_id": string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"description_sort"?: never,"id"?: string,"service_date"?: string,"user_id"?: string,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_vehicle_owner_fkey"
      columns: ["vehicle_id","user_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "services_vehicle_owner_fkey"
      columns: ["vehicle_id","user_id"]
isOneToOne: false
      referencedRelation: "vehicles_with_owners"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"vehicles": {
                  Row: {
                    "client_id": string,"created_at": string,"id": string,"make": string,"make_sort": string | null,"model": string,"model_sort": string | null,"registration_number": string,"registration_number_sort": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"id"?: string,"make": string,"make_sort"?: never,"model": string,"model_sort"?: never,"registration_number": string,"registration_number_sort"?: never,"user_id"?: string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"id"?: string,"make"?: string,"make_sort"?: never,"model"?: string,"model_sort"?: never,"registration_number"?: string,"registration_number_sort"?: never,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicles_client_owner_fkey"
      columns: ["client_id","user_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "vehicles_client_owner_fkey"
      columns: ["client_id","user_id"]
isOneToOne: false
      referencedRelation: "clients_with_counts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                }
          }
          Views: {
            "clients_with_counts": {
                  Row: {
                    "created_at": string,"full_name": string,"full_name_sort": string | null,"id": string,"phone": string,"user_id": string,"vehicle_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"vehicles_with_owners": {
                  Row: {
                    "client_id": string,"client_name": string,"client_name_sort": string | null,"created_at": string,"id": string,"make": string,"make_sort": string | null,"model": string,"model_sort": string | null,"registration_number": string,"registration_number_sort": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "vehicles_client_owner_fkey"
      columns: ["client_id","user_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "vehicles_client_owner_fkey"
      columns: ["client_id","user_id"]
isOneToOne: false
      referencedRelation: "clients_with_counts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                }
          }
          Functions: {
            [_ in never]: never
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
